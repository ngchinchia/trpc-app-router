import z from "zod";
import { query } from "../../_lib/db";
import { publicProcedure, router } from "../init";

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
  getTodos: publicProcedure.output(z.array(todoSchema)).query(async () => {
    return await query<Todo>(
      "SELECT id, content, done FROM todos ORDER BY id LIMIT 10",
    );
  }),

  getStats: publicProcedure.output(todoStatsSchema).query(async () => {
    // COUNT() returns bigint, which pg hands back as a string — cast to int
    // so the client receives numbers.
    const rows = await query<TodoStats>(
      `SELECT
         (COUNT(*))::int AS total,
         (COUNT(*) FILTER (WHERE done <> 0))::int AS done,
         (COUNT(*) FILTER (WHERE done = 0))::int AS remaining
       FROM todos`,
    );
    return rows[0] ?? { total: 0, done: 0, remaining: 0 };
  }),

  addTodo: publicProcedure
    .input(z.string())
    .output(z.boolean())
    .mutation(async (opts) => {
      await query("INSERT INTO todos (content, done) VALUES ($1, $2)", [
        opts.input,
        0,
      ]);
      return true;
    }),

  deleteTodo: publicProcedure
    .input(z.number())
    .output(z.boolean())
    .mutation(async (opts) => {
      await query("DELETE FROM todos WHERE id = $1", [opts.input]);
      return true;
    }),

  setCompletion: publicProcedure
    .input(
      z.object({
        id: z.number(),
        done: z.number(),
      }),
    )
    .output(z.boolean())
    .mutation(async (opts) => {
      await query("UPDATE todos SET done = $1 WHERE id = $2", [
        opts.input.done,
        opts.input.id,
      ]);
      return true;
    }),
});
export type todoRouter = typeof todoRouter;
