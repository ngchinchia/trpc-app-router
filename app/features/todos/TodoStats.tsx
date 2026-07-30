"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import { useTRPC } from "@/app/trpc/client/client";

export function TodoStats() {
  const trpc = useTRPC();
  const { data: stats } = useSuspenseQuery(trpc.todo.getStats.queryOptions());

  const percent =
    stats.total === 0 ? 0 : Math.round((stats.done / stats.total) * 100);

  return (
    <div className="flex w-full flex-col gap-2">
      <dl className="flex w-full gap-6 text-sm">
        <div>
          <dt className="text-zinc-500">Total</dt>
          <dd className="text-lg font-medium tabular-nums">{stats.total}</dd>
        </div>
        <div>
          <dt className="text-zinc-500">Done</dt>
          <dd className="text-lg font-medium tabular-nums">{stats.done}</dd>
        </div>
        <div>
          <dt className="text-zinc-500">Remaining</dt>
          <dd className="text-lg font-medium tabular-nums">{stats.remaining}</dd>
        </div>
      </dl>
      <div
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Todos completed"
        className="h-1.5 w-full overflow-hidden rounded bg-zinc-200 dark:bg-zinc-800"
      >
        <div
          className="h-full bg-zinc-900 transition-[width] dark:bg-zinc-100"
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}
