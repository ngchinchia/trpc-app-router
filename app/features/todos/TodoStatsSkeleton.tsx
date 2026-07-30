import { Skeleton } from "@/app/components/ui/skeleton";
const STAT_LABEL_WIDTHS = ["w-10", "w-10", "w-20"];

export function TodoStatsSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading todo stats"
      className="flex w-full flex-col gap-2"
    >
      <div className="flex w-full gap-6">
        {STAT_LABEL_WIDTHS.map((width, i) => (
          <div key={i} className="flex flex-col gap-1">
            <Skeleton className={`h-5 ${width}`} />
            <Skeleton className="h-7 w-8" />
          </div>
        ))}
      </div>
      <Skeleton className="h-1.5 w-full rounded" />
    </div>
  );
}
