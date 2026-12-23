import { cn } from "cn";
import type { ComponentProps, ReactNode } from "react";

// A page in two columns: the wide one for what the page is about, the narrow
// one for what goes with it. From `lg` only; narrower it's one column. Each
// column is a stack of `PageSection`s, and the first section of the narrow
// column keeps the rule every other section has once it sits under the wide
// one.
//
// With `top`, the page's head is the wide column's first part and the narrow
// column starts beside it. Each column flows on its own, so nothing in one
// waits for the other. On a phone the parts interleave: the head, the narrow
// column's start (`side`), the rest of the wide one (`main`), then the narrow
// column's end (`after`). The columns are boxes from `lg` and `display:
// contents` below it: one copy of each part, in the order a wide screen reads
// them.

const FIRST_RULE = {
  // A reading page's parts stand apart by space alone (docs/RULES.md §8).
  reading: undefined,
  page: "max-lg:[&>section:first-child]:border-t max-lg:[&>section:first-child]:pt-3",
} as const;

export function SplitLayout({
  top,
  main,
  side,
  after,
  size = "page",
  mainProps,
  sideProps,
  className,
}: {
  /** The wide column's head, beside the narrow column's start (above). */
  top?: ReactNode;
  /** The wide column: two thirds. */
  main: ReactNode;
  /** The narrow column: one third. */
  side: ReactNode;
  /** With `top`: the narrow column's end, after the wide column on a phone. */
  after?: ReactNode;
  /** The sections' size, for the gaps and the rule over the narrow column. */
  size?: "page" | "reading";
  /** `data-*` and the like, for the wide column. */
  mainProps?: ComponentProps<"div">;
  /** `data-*`, `aria-label`, for the narrow one. */
  sideProps?: ComponentProps<"div">;
  className?: string;
}) {
  const gap = size === "page" ? "gap-6" : "gap-8";
  const grid = cn(
    "grid grid-cols-1 gap-x-8 lg:grid-cols-3",
    size === "page" ? "gap-y-6" : "gap-y-8",
    className,
  );

  if (top === undefined) {
    return (
      <div data-slot="split-layout" className={grid}>
        <div
          {...mainProps}
          className={cn(
            "flex min-w-0 flex-col lg:col-span-2",
            gap,
            mainProps?.className,
          )}
        >
          {main}
        </div>
        <div
          {...sideProps}
          className={cn(
            "flex min-w-0 flex-col",
            FIRST_RULE[size],
            gap,
            sideProps?.className,
          )}
        >
          {side}
        </div>
      </div>
    );
  }

  // A column from `lg`; below it, its parts are the grid's own items.
  const column = cn("max-lg:contents lg:flex lg:min-w-0 lg:flex-col", gap);
  const part = cn("flex min-w-0 flex-col", gap);
  return (
    <div data-slot="split-layout" className={grid}>
      <div
        {...mainProps}
        data-slot="split-layout-wide"
        className={cn(column, "lg:col-span-2", mainProps?.className)}
      >
        <div
          data-slot="split-layout-top"
          className={cn(part, "max-lg:order-1")}
        >
          {top}
        </div>
        <div
          data-slot="split-layout-main"
          className={cn(part, "max-lg:order-3")}
        >
          {main}
        </div>
      </div>
      <div
        {...sideProps}
        data-slot="split-layout-narrow"
        className={cn(column, "lg:col-start-3", sideProps?.className)}
      >
        <div
          data-slot="split-layout-side"
          className={cn(part, "max-lg:order-2")}
        >
          {side}
        </div>
        {after !== undefined ? (
          <div
            data-slot="split-layout-after"
            className={cn(part, "max-lg:order-4")}
          >
            {after}
          </div>
        ) : null}
      </div>
    </div>
  );
}
