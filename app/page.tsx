import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ErrorBoundary } from 'react-error-boundary';
import { Suspense } from "react";

import { auth } from "./lib/auth";
import { HydrateClient, prefetch, trpc } from "./trpc/server/server";
import { ToDoList } from "./features/todos/TodoList";
import { AddTodo } from "./features/todos/AddTodo";
import { TodoStats } from "./features/todos/TodoStats";
import { TodoListSkeleton } from "./features/todos/TodoListSkeleton";
import { TodoStatsSkeleton } from "./features/todos/TodoStatsSkeleton";
import { SignOutButton } from "./features/auth/SignOutButton";

export const dynamic = "force-dynamic";

export default async function Home() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");

  prefetch(trpc.todo.getTodos.queryOptions());
  prefetch(trpc.todo.getStats.queryOptions());

  return (
    <div className="flex flex-col flex-1 items-center justify-center bg-zinc-50 font-sans dark:bg-black">
      <main className="flex flex-1 w-full max-w-3xl flex-col items-center justify-between py-32 px-16 bg-white dark:bg-black sm:items-start">
        <HydrateClient>
          <div className="flex w-full flex-col gap-4">
            <div className="flex w-full items-center justify-between gap-4">
              <span className="truncate text-sm text-muted-foreground">
                {session.user.email}
              </span>
              <SignOutButton />
            </div>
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
