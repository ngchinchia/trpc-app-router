"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTRPC } from "@/app/trpc/client/client";
import { useState } from "react";

export function AddTodo() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  const [isOpen, setIsOpen] = useState(false);

  const addTodo = useMutation(
    trpc.todo.addTodo.mutationOptions({
      onSuccess: async () => {
        // pathFilter() covers the whole todo router, so getStats refreshes too
        await queryClient.invalidateQueries(trpc.todo.pathFilter());
        setIsOpen(false);
      },
    }),
  );

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="rounded border border-zinc-300 px-3 py-1.5 text-sm dark:border-zinc-700"
      >
        Create todo
      </button>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const trimmed = String(
          new FormData(e.currentTarget).get("content") ?? "",
        ).trim();
        if (!trimmed) return;
        addTodo.mutate(trimmed);
      }}
      className="flex w-full items-center gap-2"
    >
      <input
        autoFocus
        name="content"
        defaultValue=""
        onKeyDown={(e) => {
          if (e.key === "Escape") setIsOpen(false);
        }}
        onBlur={() => {
          if (!addTodo.isPending) setIsOpen(false);
        }}
        disabled={addTodo.isPending}
        placeholder="What needs doing?"
        className="flex-1 rounded border border-zinc-300 px-3 py-1.5 text-sm disabled:opacity-50 dark:border-zinc-700 dark:bg-transparent"
      />
      {addTodo.error ? (
        <span className="text-sm text-red-600">{addTodo.error.message}</span>
      ) : null}
    </form>
  );
}
