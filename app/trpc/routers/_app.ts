import { router } from "../init";
import { todoRouter } from "./todoRouter";

export const appRouter = router({
  todo: todoRouter,
});
appRouter.todo;

export type AppRouter = typeof appRouter;
