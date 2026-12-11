import { cn } from "cn";
import type { ReactNode } from "react";

// What the canvas is saying right now (Schedule's "Showing every section of
// CMSC351…"), as a small card floating over the top of the canvas, just
// under the calendar's day names: never a second bar under the family bar
// (docs/decisions.md, "One bar at the top"). It floats; the calendar keeps
// its room at the top of the grid, so it never covers the first classes,
// and scrolls what it shows clear of it (`data-canvas-hint`). Its width is
// set, not its content's, so a hint's container queries (`@xl:` and up) see
// the room it has.

export function CanvasHint({
  children,
  className,
}: {
  /** A one-line hint (two on a phone). */
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      data-canvas-hint=""
      className={cn(
        // One line is 34px whatever it holds, words alone or words and a
        // small button: the room the calendar holds for it from its first
        // paint (review r9: a hint with a button was 38px and moved the
        // grid 4px down as it came).
        "@container/canvas pointer-events-auto flex min-h-8.5 w-[min(100%,44rem)] items-center rounded-2xl border border-keyline bg-raised px-3 py-1 text-xs shadow-pop max-md:px-2.5",
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 items-center">{children}</div>
    </div>
  );
}
