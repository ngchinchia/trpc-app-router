# trpc-app-router

A multi-user todo app demonstrating end-to-end type safety with **tRPC v11**, **TanStack Query v5**, and the **Next.js App Router** — including server-side prefetching with RSC hydration into the client cache, behind email/password authentication.

## Stack

| Layer | Choice |
|---|---|
| Framework | Next.js 16 (App Router, React 19) |
| API | tRPC v11 + `@trpc/tanstack-react-query` |
| Auth | better-auth (email + password, cookie sessions) |
| Data fetching | TanStack Query v5 (Suspense + hydration) |
| Database | PostgreSQL 16 via `pg` (raw SQL, no ORM) |
| Validation | zod v4 (inputs) |
| UI | Tailwind CSS v4 + shadcn/ui (`base-vega` style, Base UI primitives) |

## Getting started

### 1. Environment

Create `.env.local` in the project root. It's read by **both** Next.js and Docker Compose:

```bash
POSTGRES_USER=postgres
POSTGRES_PASSWORD=postgres
POSTGRES_DB=todos
DATABASE_URL=postgres://postgres:postgres@localhost:5432/todos

BETTER_AUTH_SECRET=<32+ random chars — signs session cookies>
BETTER_AUTH_URL=http://localhost:3000
```

The first three are consumed by the Postgres container; `DATABASE_URL` is what [app/lib/db.ts](app/lib/db.ts) connects with. Keep them consistent — nothing validates that they agree.

The last two configure better-auth in [app/lib/auth.ts](app/lib/auth.ts). Generate a secret with `openssl rand -base64 32`; changing it invalidates every existing session. Neither is `NEXT_PUBLIC_`, so both stay server-side — [auth-client.ts](app/lib/auth-client.ts) deliberately passes no `baseURL` and resolves the origin from the browser instead.

### 2. Database

```bash
docker compose up -d
```

This starts Postgres on `localhost:5432` and applies both files in [app/lib/db/init/](app/lib/db/init/), in filename order:

1. `betterauth_migration.sql` — better-auth's `user`, `session`, `account`, `verification` tables
2. `schema.sql` — the `todos` table, whose `user_id` has a foreign key onto `user(id)`

The order matters: `schema.sql` cannot run first, because the table it references doesn't exist yet. `b` sorts before `s`, so it works — rename either file and it breaks.

> **Important:** files in `db/init` run **only when the data volume is empty** — that's how Docker's `docker-entrypoint-initdb.d` works. Adding a third `.sql` file to that directory will *not* apply it to an existing database. See [Changing the schema](#changing-the-schema) below.

### 3. Run

```bash
npm install
npm run dev
```

Open http://localhost:3000. You'll be redirected to `/sign-in`; create an account at `/sign-up` first. Todos are per-user, so a second account starts with an empty list.

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run build` | Production build |
| `npm run start` | Serve the production build |
| `npm run lint` | ESLint |

There is no test suite or migration runner yet.

## Project structure

```
app/
├── lib/
│   ├── auth.ts            # betterAuth() server instance
│   ├── auth-client.ts     # createAuthClient() for the browser
│   ├── db.ts              # pg Pool + query() helper
│   ├── db/init/           # Seed SQL, applied in filename order (first-boot only)
│   │   ├── betterauth_migration.sql
│   │   └── schema.sql
│   └── utils.ts           # cn() — clsx + tailwind-merge
├── api/
│   ├── auth/[...all]/     # better-auth's own router (sign-in/up/out, session)
│   └── trpc/[trpc]/       # HTTP entry point for browser tRPC calls
├── components/ui/         # shadcn components (button, card, field, input, …)
├── features/
│   ├── auth/              # SignInForm, SignUpForm, SignOutButton, schemas
│   └── todos/             # Feature components + their skeletons
├── trpc/
│   ├── init.ts            # initTRPC, context creation, protectedProcedure
│   ├── routers/           # appRouter + todoRouter
│   ├── client/            # Browser QueryClient, TRPCReactProvider
│   └── server/            # RSC-side proxy, prefetch(), HydrateClient
├── sign-in/, sign-up/     # Auth pages (redirect to / when already signed in)
├── layout.tsx
└── page.tsx
```

## Architecture

### Two paths to the same router

The tRPC router is reachable two ways, and only one of them crosses a network boundary:

- **Browser** → `httpBatchLink` → `/api/trpc` → `fetchRequestHandler` → router
- **RSC** → `createTRPCOptionsProxy({ router: appRouter })` → router **directly, in-process**

Server components call procedures as plain functions — no HTTP, no serialization. Both paths share the same router and the same `createTRPCContext`, so the type contract is identical either way.

[app/trpc/server/server.tsx](app/trpc/server/server.tsx) imports `server-only` to guarantee the in-process path can never be pulled into a client bundle (which would drag the DB pool into the browser).

### Initial render

![Initial render architecture](docs/System_Architecture_Initial_Render.png)

1. The browser makes an **HTTP page request**. No `/api/trpc` call happens anywhere in this flow.
2. The server component [page.tsx](app/page.tsx) reads the session and redirects to `/sign-in` if there isn't one, then calls `prefetch()` for `getTodos` and `getStats`. These reach the procedures **in-process** — the "tRPC Routes & Procedures" box is entered by direct function call, not over the network.
3. The procedures query Postgres and the results fill a **per-request** QueryClient (the server cache), created by `cache(makeQueryClient)` in [server.tsx](app/trpc/server/server.tsx).
4. `<HydrateClient>` **dehydrates** that cache into the RSC payload; the browser's **singleton** QueryClient **hydrates** from it. That's the dotted line — a one-way handoff of serialized state, not a live connection. The server cache is then discarded.
5. Client components read from the hydrated client cache, so `useSuspenseQuery` resolves on first render without a round trip. The `<Suspense>` fallbacks never flash for prefetched queries.

Each feature sits behind its own `<Suspense>` + `<ErrorBoundary>` pair with a matching skeleton, so a failure in one doesn't take down the other.

### During mutation

![Mutation architecture](docs/System_Architecture_During_Mutation.png)

Once hydrated, the server cache is gone and the picture inverts — every arrow is now a real network call:

1. A client component fires a mutation (e.g. the checkbox in [TodoList.tsx](app/features/todos/TodoList.tsx)), which goes out as an **HTTP POST to `/api/trpc`** — the blue path. This is the only entry point the browser ever uses, handled by [route.ts](app/api/trpc/[trpc]/route.ts).
2. The procedure writes to Postgres.
3. On success the mutation calls `queryClient.invalidateQueries(trpc.todo.pathFilter())`, marking every `todo.*` query stale. React Query refetches them as **HTTP GETs** — the green path — which is why one toggle refreshes both `getTodos` and `getStats`.
4. Fresh data lands in the client cache, and any component subscribed to those queries **re-renders**.

The contrast between the two diagrams is the point: the initial render never touches `/api/trpc`, while every post-hydration interaction does. Same router, same procedures, same context — different door.

Note that step 3 is a full server round trip, so the UI reflects a change only after it lands. See [Known gaps](#known-gaps) on optimistic updates.

### Type safety

Both directions of every procedure are validated at runtime by zod, not merely asserted in TypeScript. In [todoRouter.ts](app/trpc/routers/todoRouter.ts), `todoSchema` and `todoStatsSchema` are the single source of truth — the TypeScript types are derived from them with `z.infer`, so the runtime check and the compile-time type cannot drift apart.

This matters because `query<T>()` in [db.ts](app/lib/db.ts) is only a cast: `pg` does not verify that rows match `T`. The `.output()` schemas are what actually enforce the shape. Concretely:

- A renamed, dropped, or retyped column throws `Output validation failed` at the procedure, instead of flowing into React as `undefined` and rendering wrong data.
- Columns absent from the schema are **stripped**, so a new column can't accidentally reach the browser — and won't appear in the UI until you add it to `todoSchema`.
- Queries name their columns explicitly rather than using `SELECT *`, so a missing column fails at the SQL layer with the column name in the error.

Client-side types flow from this automatically: [TodoList.tsx](app/features/todos/TodoList.tsx) derives its row type via `inferRouterOutputs` rather than redeclaring it, so a change to `todoSchema` surfaces as a compile error in the component.

## Authentication

Email and password via [better-auth](https://better-auth.com). It owns its own HTTP router, its own tables, and the session cookie; the app never writes credentials itself.

### The pieces

- [app/lib/auth.ts](app/lib/auth.ts) — the server instance. Gets its own `pg` Pool (better-auth manages that connection itself, so it doesn't share [db.ts](app/lib/db.ts)'s pool). `nextCookies()` is listed **last** in `plugins`, which is what lets it set cookies through Next's `cookies()` API.
- [app/api/auth/[...all]/route.ts](app/api/auth/[...all]/route.ts) — a three-line catch-all that hands `GET`/`POST` to `toNextJsHandler(auth)`. Every `/api/auth/*` endpoint comes from there.
- [app/lib/auth-client.ts](app/lib/auth-client.ts) — the browser client. The forms call `authClient.signIn.email()` / `signUp.email()` / `signOut()` rather than a tRPC procedure, deliberately: those requests go through better-auth's own router, so its rate limiting and origin check apply and it sets the cookie on its own response.
- [app/features/auth/schemas.ts](app/features/auth/schemas.ts) — zod schemas the forms validate against **client-side**, so field errors render without a round trip. better-auth still validates its own body server-side; what it can't know is app-level rules like `confirmPassword` matching.

### Two gates, not one

Access is enforced in two independent places, and both are necessary:

| Gate | Where | Protects |
|---|---|---|
| Page redirect | [page.tsx](app/page.tsx), [sign-in/page.tsx](app/sign-in/page.tsx), [sign-up/page.tsx](app/sign-up/page.tsx) | The rendered UI — a signed-out visitor is redirected to `/sign-in`, and a signed-in one away from the auth pages |
| `protectedProcedure` | [app/trpc/init.ts](app/trpc/init.ts) | The data — throws `UNAUTHORIZED` before any procedure body runs |

The page redirect is UX, not security: it only decides what to render. Anyone can `POST /api/trpc` directly, so the procedure gate is what actually keeps data private. There is no `middleware.ts` — each page reads the session itself with `auth.api.getSession()`.

### Context and `protectedProcedure`

`createTRPCContext` calls `auth.api.getSession({ headers })` and puts `session` / `user` on the context (both `null` when signed out). It receives only headers, because reading a session emits no cookie — there's no response to write back to.

`protectedProcedure` is `publicProcedure` plus a middleware that throws `UNAUTHORIZED` when either is null and re-`next()`s the context with both **narrowed to non-null**. Downstream procedures get `ctx.user.id` as a plain `string`, no optional chaining. This works identically on both paths from [Two paths to the same router](#two-paths-to-the-same-router): the RSC path builds the same context from `await headers()`, so a prefetch is subject to the same check as an HTTP call.

### Ownership is enforced in SQL

`protectedProcedure` proves only that *someone* is signed in — not that they own row 42. Every query in [todoRouter.ts](app/trpc/routers/todoRouter.ts) therefore carries `user_id = $n`:

- Reads filter by it, so `getTodos` and `getStats` see only the caller's rows (and agree with each other — the `WHERE` clauses match).
- Writes put it in the `WHERE` clause rather than doing a separate ownership `SELECT` first, so there's no window between checking the owner and acting on the row.
- Mutations use `RETURNING id` and throw `NOT_FOUND` when nothing matched. An id belonging to someone else has to fail loudly, because the client treats `onSuccess` as confirmation and would otherwise report a phantom success.

### Session cookies

Sessions are cookie-based, with `cookieCache` enabled (`maxAge: 300`). `getSession` reads a signed `better-auth.session_data` cookie instead of hitting Postgres on every request.

The tradeoff is **revocation lag**: a session revoked server-side, or from another device, stays usable for up to 5 minutes, because the server can't clear a cookie it isn't answering. Signing out on the current device is unaffected — that clears the cookie directly. For a call that must see live state, pass `query: { disableCookieCache: true }` on that specific call.

### Cache hygiene on session change

Sign-in, sign-up, and sign-out all do the same three things after the auth call:

```ts
queryClient.clear();   // the cached todos belong to the previous visitor
router.push("/…");
router.refresh();      // the page gate reads the cookie server-side
```

`queryClient.clear()` matters because the client QueryClient is a singleton that outlives the session — without it, the previous user's todos can flash back for whoever signs in next. `router.refresh()` matters because the redirect lives in a server component, so the RSC tree has to be refetched for it to take effect. Sign-out clears the cache even if the request failed: the local session is over either way.

## API surface

All todo procedures live in [app/trpc/routers/todoRouter.ts](app/trpc/routers/todoRouter.ts) under the `todo` namespace. Every one is a `protectedProcedure`, is scoped to `ctx.user.id`, and has `.output()` validation.

| Procedure | Type | Input | Output | Notes |
|---|---|---|---|---|
| `getTodos` | query | — | `Todo[]` | Explicit column list, `WHERE user_id`, `ORDER BY id LIMIT 10` |
| `getStats` | query | — | `TodoStats` | Aggregated in SQL over the caller's rows; counts cast to `int` because `COUNT()` returns `bigint` (which `pg` yields as a string) |
| `addTodo` | mutation | `string` | `boolean` | Content. `user_id` is `NOT NULL` with no default, so omitting it fails the insert |
| `setCompletion` | mutation | `{ id, done }` | `boolean` | `done` is `0`/`1`. Throws `NOT_FOUND` if the row isn't the caller's |
| `deleteTodo` | mutation | `number` | `boolean` | Id. Throws `NOT_FOUND` if the row isn't the caller's |

Auth is **not** part of this surface — it lives at `/api/auth/*` and is called through `authClient`. See [Authentication](#authentication).

## Database

```sql
CREATE TABLE todos (
  id      SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  done    INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX idx_todos_user_id ON todos(user_id);
```

`done` is an `INTEGER` (`0`/`1`), not a boolean — hence the `!== 0` checks in the UI.

`user_id` is `TEXT`, matching better-auth's `user.id`. `ON DELETE CASCADE` means deleting a user takes their todos with them. The index backs the `WHERE user_id = $1` that every todo query carries.

Alongside it, better-auth owns four tables from `betterauth_migration.sql` — `user`, `session`, `account` (where the password hash lives), and `verification`. They're quoted and camelCased because better-auth generated them; `"user"` in particular **must** stay quoted, since `user` is a reserved word in Postgres. Regenerate them with:

```bash
npx @better-auth/cli generate
```

Note that `todoSchema` covers only the `todos` table. The auth tables are never read through `query()` — better-auth reaches them through its own pool.

### Changing the schema

Because `db/init` only runs against an empty volume, you have two options. Note that a reset destroys the auth tables too — every account has to be recreated.

**Reset (destroys all data):**

```bash
docker compose down -v
docker compose up -d
```

**Apply in place:**

```bash
docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < your-migration.sql
```

After changing columns you **must** update `todoSchema` in [todoRouter.ts](app/trpc/routers/todoRouter.ts) and the column list in the `SELECT`. Nothing infers the schema from Postgres, so the two are kept in sync by hand — but unlike a plain TypeScript type, a mismatch now fails loudly rather than silently. See [Type safety](#type-safety).

## Working on this codebase

### shadcn/ui

`components.json` aliases are pointed at `@/app/components/ui`, not the default `@/components/ui`, because this project keeps everything under `app/`. New components land in the right place automatically:

```bash
npx shadcn@latest add <component>
```

The `base-vega` style uses [Base UI](https://base-ui.com) primitives rather than Radix, so component APIs differ from the Radix-based shadcn docs (e.g. `data-checked` instead of `data-state="checked"`).

### Next.js version

This project targets a Next.js version whose APIs may differ from older documentation. Consult the bundled docs in `node_modules/next/dist/docs/` rather than relying on memory. See [AGENTS.md](AGENTS.md).

## Known gaps

Deliberate omissions, documented so they aren't mistaken for oversights:

- **No data transformer.** superjson is scaffolded but commented out in [client.tsx](app/trpc/client/client.tsx) and [query-client.ts](app/trpc/client/query-client.ts). Harmless while every column is JSON-native, but the moment a `TIMESTAMP` column is added, `pg` returns a `Date`, the type claims `Date`, and the client receives a string. Enabling it requires all three sites: `initTRPC.create()`, the `httpBatchLink`, and the dehydrate/hydrate pair.

  Note that output validation does **not** cover this: `.output()` runs on the server *before* serialization, so it would happily validate a real `Date` that then goes over the wire as a string. The two fixes are complementary.
- **No optimistic updates.** Mutations wait for the server, then invalidate. Note that `getStats` would need delta-patching rather than recomputation, since `getTodos` is capped at `LIMIT 10` and isn't the full table.
- **No email verification, password reset, or social providers.** `emailAndPassword` is the only enabled method, and `emailVerified` is written but never checked. There's no mailer wired up, so any flow that sends an email is out of scope for now.
- **No `middleware.ts`.** Each protected page reads the session itself. Fine at this size; a route-matcher middleware would be the move once there are more of them, though the `protectedProcedure` gate would still be the one doing the real work.
- **Revocation lags by up to 5 minutes** while `cookieCache` is on. See [Session cookies](#session-cookies) for why, and the escape hatch.
- **No migration runner.** The auth tables come from a one-time generated `.sql` file. A better-auth upgrade that changes its schema has to be applied by hand — see [Changing the schema](#changing-the-schema).
