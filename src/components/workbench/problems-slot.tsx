import type { ReactNode } from "react";

/**
 * The problem count's place in the bar: as wide as the widest it says at
 * this width ("99 problems", or "99" below 1280px), so nothing beside it
 * moves as the count arrives, changes, or differs from schedule to
 * schedule. A set width, not its words' own, which the web font arriving
 * late would change. The count stands at its end.
 */
export function ProblemsSlot({ children }: { children?: ReactNode }) {
  return (
    <div
      data-problems-slot=""
      className="flex h-7 w-14 shrink-0 items-center justify-end max-[400px]:w-12 xl:w-30"
    >
      {children}
    </div>
  );
}
