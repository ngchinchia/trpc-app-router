import { initTRPC, TRPCError } from "@trpc/server";
import { ZodError, z } from "zod";

import { auth } from "@/app/lib/auth";

// Headers are all we need: reading a session emits no cookie, so there is no
// response to write back to. Sign-in/up/out go to /api/auth/* via authClient,
// where better-auth's own router sets the cookie.
export const createTRPCContext = async (opts: { headers: Headers }) => {
  const sessionData = await auth.api.getSession({ headers: opts.headers });

  return {
    headers: opts.headers,
    session: sessionData?.session ?? null,
    user: sessionData?.user ?? null,
  };
};

const t = initTRPC
  .context<Awaited<ReturnType<typeof createTRPCContext>>>()
  .create({
    // Surfaces zod field errors on error.data.zodError so a caller can render
    // them per-field instead of re-parsing input client-side. Nothing consumes
    // this yet — the auth forms validate locally now — but it stays for the
    // todo procedures' input. The formatter is global across every procedure,
    // so the keys can only be a string record: there's no per-procedure input
    // type to narrow against here.
    errorFormatter({ shape, error }) {
      return {
        ...shape,
        data: {
          ...shape.data,
          zodError:
            error.cause instanceof ZodError
              ? (z.flattenError(error.cause).fieldErrors as Record<
                  string,
                  string[] | undefined
                >)
              : null,
        },
      };
    },
  });

export const router = t.router;
export const createCallerFactory = t.createCallerFactory;
export const publicProcedure = t.procedure;

// Narrows session/user to non-null for everything downstream.
export const protectedProcedure = t.procedure.use(async ({ ctx, next }) => {
  if (!ctx.session || !ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED" });
  }
  return next({ ctx: { ...ctx, session: ctx.session, user: ctx.user } });
});
