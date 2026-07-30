import { initTRPC } from "@trpc/server";

export const createTRPCContext = async (opts: { headers: Headers }) => {
  // const user = await auth(opts.headers);

  const token = opts.headers.get("authorization");

  // In a real app, you would verify the token and look up the user
  const user = token
    ? { email: "user@example.com" }
    : { email: "testuser@example.com" };

  return {
    user,
  };
};

const t = initTRPC
  .context<Awaited<ReturnType<typeof createTRPCContext>>>()
  .create();

export const router = t.router;
export const createCallerFactory = t.createCallerFactory;
export const publicProcedure = t.procedure;
