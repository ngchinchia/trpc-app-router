"use client";

import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import type { inferRouterOutputs } from "@trpc/server";
import { useTRPC } from "@/app/trpc/client/client";
import type { AppRouter } from "@/app/trpc/routers/_app";
import { Badge } from "@/app/components/ui/badge";
import { Button } from "@/app/components/ui/button";
import { Checkbox } from "@/app/components/ui/checkbox";
import { Trash2Icon } from "lucide-react";
import { cn } from "@/app/_lib/utils";

type Todo = inferRouterOutputs<AppRouter>["todo"]["getTodos"][number];

function TodoItem({ todo }: { todo: Todo }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  
  const done = todo.done !== 0;

  const setCompletion = useMutation(
    trpc.todo.setCompletion.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries(trpc.todo.pathFilter());
      },
    }),
  );

  const deleteTodo = useMutation(
    trpc.todo.deleteTodo.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries(trpc.todo.pathFilter());
      },
    }),
  );

  return (
    <li className="flex items-center gap-3 rounded-md border border-border px-3 py-2">
      <span
        aria-hidden
        className={cn(
          "size-2 shrink-0 rounded-full",
          done ? "bg-emerald-500" : "bg-amber-500",
        )}
      />
      <Checkbox
        checked={done}
        disabled={setCompletion.isPending}
        onCheckedChange={(checked) =>
          setCompletion.mutate({ id: todo.id, done: checked ? 1 : 0 })
        }
        aria-label={`Mark "${todo.content}" as ${done ? "not done" : "done"}`}
      />
      <span
        className={cn(
          "flex-1 text-sm",
          done && "text-muted-foreground line-through",
        )}
      >
        {todo.content}
      </span>
      <Badge
        className={cn(done ? "bg-emerald-500" : "bg-amber-500")}
        variant={done ? "secondary" : "outline"}
      >
        {done ? "Done" : "Pending"}
      </Badge>
      <Button
        variant="ghost"
        size="icon-xs"
        disabled={deleteTodo.isPending}
        onClick={() => deleteTodo.mutate(todo.id)}
        aria-label={`Delete "${todo.content}"`}
        className="text-muted-foreground hover:text-destructive"
      >
        <Trash2Icon />
      </Button>
    </li>
  );
}

export function ToDoList() {
  const trpc = useTRPC();
  const { data: todos } = useSuspenseQuery(trpc.todo.getTodos.queryOptions());
  if (todos.length === 0) {
    return <p className="text-muted-foreground">No todos yet.</p>;
  }

  return (
    <ul className="w-full space-y-2">
      {todos.map((todo) => (
        <TodoItem key={todo.id} todo={todo} />
      ))}
    </ul>
  );
}
