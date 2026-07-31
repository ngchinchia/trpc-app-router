import { TRPCError } from "@trpc/server";
import z from "zod";
import { query } from "../../lib/db";
import { protectedProcedure, router } from "../init";

// These schemas are the single source of truth: they validate at runtime AND
// derive the TypeScript types, so the two can't drift apart. `query<T>()` is
// only a cast — the `.output()` calls below are what actually enforce shape.
const todoSchema = z.object({
  id: z.number(),
  content: z.string(),
  done: z.number(),
});

const todoStatsSchema = z.object({
  total: z.number(),
  done: z.number(),
  remaining: z.number(),
});

type Todo = z.infer<typeof todoSchema>;
type TodoStats = z.infer<typeof todoStatsSchema>;

export const todoRouter = router({
  // Columns are listed explicitly rather than SELECT *, so a dropped or
  // renamed column fails loudly here instead of arriving as undefined.
  getTodos: protectedProcedure
    .output(z.array(todoSchema))
    .query(async ({ ctx }) => {
      // Scoped to ctx.user.id — protectedProcedure only proves the caller is
      // signed in, so without this filter every user reads the whole table.
      return await query<Todo>(
        "SELECT id, content, done FROM todos WHERE user_id = $1 ORDER BY id LIMIT 10",
        [ctx.user.id],
      );
    }),

  getStats: protectedProcedure
    .output(todoStatsSchema)
    .query(async ({ ctx }) => {
      // COUNT() returns bigint, which pg hands back as a string — cast to int
      // so the client receives numbers. The WHERE has to match getTodos or the
      // totals won't agree with the list rendered next to them.
      const rows = await query<TodoStats>(
        `SELECT
         (COUNT(*))::int AS total,
         (COUNT(*) FILTER (WHERE done <> 0))::int AS done,
         (COUNT(*) FILTER (WHERE done = 0))::int AS remaining
       FROM todos
       WHERE user_id = $1`,
        [ctx.user.id],
      );
      return rows[0] ?? { total: 0, done: 0, remaining: 0 };
    }),

  addTodo: protectedProcedure
    .input(z.string())
    .output(z.boolean())
    .mutation(async ({ ctx, input }) => {
      // user_id is NOT NULL with no default, so omitting it fails the insert.
      await query(
        "INSERT INTO todos (content, done, user_id) VALUES ($1, $2, $3)",
        [input, 0, ctx.user.id],
      );
      return true;
    }),

  // The ownership check lives in the WHERE clause rather than a separate SELECT
  // so there's no gap between reading the owner and acting on the row. RETURNING
  // tells us whether anything actually matched: an id belonging to someone else
  // deletes nothing, and that has to surface as an error instead of a silent
  // success, since the client treats onSuccess as confirmation.
  deleteTodo: protectedProcedure
    .input(z.number())
    .output(z.boolean())
    .mutation(async ({ ctx, input }) => {
      const rows = await query<{ id: number }>(
        "DELETE FROM todos WHERE id = $1 AND user_id = $2 RETURNING id",
        [input, ctx.user.id],
      );
      if (rows.length === 0) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Todo not found" });
      }
      return true;
    }),

  setCompletion: protectedProcedure
    .input(
      z.object({
        id: z.number(),
        done: z.number(),
      }),
    )
    .output(z.boolean())
    .mutation(async ({ ctx, input }) => {
      const rows = await query<{ id: number }>(
        "UPDATE todos SET done = $1 WHERE id = $2 AND user_id = $3 RETURNING id",
        [input.done, input.id, ctx.user.id],
      );
      if (rows.length === 0) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Todo not found" });
      }
      return true;
    }),
});
export type todoRouter = typeof todoRouter;
