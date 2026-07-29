import z from 'zod';
import { query } from '../_lib/db';
import { publicProcedure, router } from './trpc';
 
type Todo = {
  id: number;
  content: string;
  done: number;
};
export const appRouter = router({
  getTodos: publicProcedure.query(async () => {
    return await query<Todo>("SELECT * FROM todos ORDER BY id");
  }),

  addTodo: publicProcedure.input(z.string()).mutation(async (opts) => {
    await query(
      "INSERT INTO todos (content, done) VALUES ($1, $2)",
      [opts.input, 0],
    );
    return true;
  }),

  setDone: publicProcedure
    .input(
      z.object({
        id: z.number(),
        done: z.number(),
      }),
    )
    .mutation(async (opts) => {
      await query(
        "UPDATE todos SET done = $1 WHERE id = $2",
        [opts.input.done, opts.input.id],
      );
      return true;
    }),
});
 
export type AppRouter = typeof appRouter;