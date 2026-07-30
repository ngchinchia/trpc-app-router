import { HydrateClient, prefetch, trpc } from "./trpc/server/server";
import { ErrorBoundary } from 'react-error-boundary';
import { Suspense } from "react";
import { ToDoList } from "./features/todos/TodoList";
import { AddTodo } from "./features/todos/AddTodo";
import { TodoStats } from "./features/todos/TodoStats";
import { TodoListSkeleton } from "./features/todos/TodoListSkeleton";
import { TodoStatsSkeleton } from "./features/todos/TodoStatsSkeleton";

export const dynamic = "force-dynamic";

export default function Home() {
  prefetch(trpc.todo.getTodos.queryOptions());
  prefetch(trpc.todo.getStats.queryOptions());

  return (
    <div className="flex flex-col flex-1 items-center justify-center bg-zinc-50 font-sans dark:bg-black">
      <main className="flex flex-1 w-full max-w-3xl flex-col items-center justify-between py-32 px-16 bg-white dark:bg-black sm:items-start">
        <HydrateClient>
          <div className="flex w-full flex-col gap-4">
            <AddTodo />
            <ErrorBoundary fallback={<div>Todo Stats Broke.</div>}>
              <Suspense fallback={<TodoStatsSkeleton />}>
                <TodoStats />
              </Suspense>
            </ErrorBoundary>
            <ErrorBoundary fallback={<div>Todo List Broke.</div>}>
              <Suspense fallback={<TodoListSkeleton />}>
                <ToDoList />
              </Suspense>
            </ErrorBoundary>
          </div>
        </HydrateClient>
      </main>
    </div>
  );
}
