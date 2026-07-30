# trpc-app-router

A todo app demonstrating end-to-end type safety with **tRPC v11**, **TanStack Query v5**, and the **Next.js App Router** — including server-side prefetching with RSC hydration into the client cache.

## Stack

| Layer | Choice |
|---|---|
| Framework | Next.js 16 (App Router, React 19) |
| API | tRPC v11 + `@trpc/tanstack-react-query` |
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
```

The first three are consumed by the Postgres container; `DATABASE_URL` is what [app/_lib/db.ts](app/_lib/db.ts) connects with. Keep them consistent — nothing validates that they agree.

### 2. Database

```bash
docker compose up -d
```

This starts Postgres on `localhost:5432` and applies [app/_lib/db/init/schema.sql](app/_lib/db/init/schema.sql).

> **Important:** files in `db/init` run **only when the data volume is empty** — that's how Docker's `docker-entrypoint-initdb.d` works. Adding a second `.sql` file to that directory will *not* apply it to an existing database. See [Changing the schema](#changing-the-schema) below.

### 3. Run

```bash
npm install
npm run dev
```

Open http://localhost:3000.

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
├── _lib/
│   ├── db.ts              # pg Pool + query() helper
│   ├── db/init/schema.sql # Seed schema (first-boot only)
│   └── utils.ts           # cn() — clsx + tailwind-merge
├── api/trpc/[trpc]/
│   └── route.ts           # HTTP entry point for browser calls
├── components/ui/         # shadcn components (button, badge, checkbox, skeleton)
├── features/todos/        # Feature components + their skeletons
├── trpc/
│   ├── init.ts            # initTRPC, context creation
│   ├── routers/           # appRouter + todoRouter
│   ├── client/            # Browser QueryClient, TRPCReactProvider
│   └── server/            # RSC-side proxy, prefetch(), HydrateClient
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
2. The server component [page.tsx](app/page.tsx) calls `prefetch()` for `getTodos` and `getStats`. These reach the procedures **in-process** — the "tRPC Routes & Procedures" box is entered by direct function call, not over the network.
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

This matters because `query<T>()` in [db.ts](app/_lib/db.ts) is only a cast: `pg` does not verify that rows match `T`. The `.output()` schemas are what actually enforce the shape. Concretely:

- A renamed, dropped, or retyped column throws `Output validation failed` at the procedure, instead of flowing into React as `undefined` and rendering wrong data.
- Columns absent from the schema are **stripped**, so a new column can't accidentally reach the browser — and won't appear in the UI until you add it to `todoSchema`.
- Queries name their columns explicitly rather than using `SELECT *`, so a missing column fails at the SQL layer with the column name in the error.

Client-side types flow from this automatically: [TodoList.tsx](app/features/todos/TodoList.tsx) derives its row type via `inferRouterOutputs` rather than redeclaring it, so a change to `todoSchema` surfaces as a compile error in the component.

## API surface

All procedures live in [app/trpc/routers/todoRouter.ts](app/trpc/routers/todoRouter.ts) under the `todo` namespace. Every one has both `.input()` and `.output()` validation.

| Procedure | Type | Input | Output | Notes |
|---|---|---|---|---|
| `getTodos` | query | — | `Todo[]` | Explicit column list, `ORDER BY id LIMIT 10` |
| `getStats` | query | — | `TodoStats` | Aggregated in SQL; counts cast to `int` because `COUNT()` returns `bigint` (which `pg` yields as a string) |
| `addTodo` | mutation | `string` | `boolean` | Content |
| `setCompletion` | mutation | `{ id, done }` | `boolean` | `done` is `0`/`1` |
| `deleteTodo` | mutation | `number` | `boolean` | Id |

## Database

```sql
CREATE TABLE todos (
  id      SERIAL PRIMARY KEY,
  content TEXT NOT NULL,
  done    INTEGER NOT NULL DEFAULT 0
);
```

`done` is an `INTEGER` (`0`/`1`), not a boolean — hence the `!== 0` checks in the UI.

### Changing the schema

Because `db/init` only runs against an empty volume, you have two options:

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
- **Auth is stubbed.** [init.ts](app/trpc/init.ts) reads an `authorization` header and returns a hardcoded user. Every procedure is `publicProcedure`.
