import { Skeleton } from "@/app/components/ui/skeleton";

// Mirrors the layout of <ToDoList />: a space-y-2 list of single-line rows.
// h-6 matches the default text line box; the ragged widths read as text.
const ROW_WIDTHS = ["w-3/4", "w-1/2", "w-2/3", "w-5/6", "w-1/3"];

export function TodoListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <ul
      role="status"
      aria-label="Loading todos"
      className="w-full space-y-2"
    >
      {Array.from({ length: rows }, (_, i) => (
        <li key={i}>
          <Skeleton className={`h-6 ${ROW_WIDTHS[i % ROW_WIDTHS.length]}`} />
        </li>
      ))}
    </ul>
  );
}
