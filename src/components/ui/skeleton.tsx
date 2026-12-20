import { cn } from "cn";
import type * as React from "react";
import { ROW_GAP } from "./list-row";

/** A neutral loading/empty bar. Decorative: hidden from assistive tech. */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden="true"
      className={cn("animate-pulse rounded-md bg-hover", className)}
      {...props}
    />
  );
}

// Loading is a skeleton in the shape of what's coming, never a spinner in
// the middle of a page (docs/COHESION.md §3, Phase 2): a list's rows, or a
// page's header over its rows. The bars vary in width, so they read as text.
const WIDTHS = [0.62, 0.5, 0.7, 0.56, 0.66, 0.45];

/**
 * Rows loading, in `ListRow`'s shape and pitch: a dot, a line and a shorter
 * second line, a value at the right, the row's gap under each. `compact` is
 * a compact list's one line, its words alone. It's the one element a screen reader hears:
 * "Loading" or what's loading.
 */
function RowSkeleton({
  rows = 3,
  label = "Loading",
  inset = true,
  density = "regular",
  className,
}: {
  rows?: number;
  /** What's loading, for screen readers ("Loading your deadlines"). */
  label?: string;
  /** Inset as a panel's rows are; `false` for rows flush with a page's column. */
  inset?: boolean;
  /** The density of the `ListRow`s that replace it. */
  density?: "regular" | "compact";
  className?: string;
}) {
  const compact = density === "compact";
  return (
    <div
      role="status"
      aria-label={label}
      data-slot="row-skeleton"
      className={cn("flex flex-col", className)}
    >
      {Array.from({ length: rows }, (_, i) => {
        const width = `${(WIDTHS[i % WIDTHS.length] ?? 0.6) * 100}%`;
        return (
          <div
            // Rows never reorder.
            // biome-ignore lint/suspicious/noArrayIndexKey: see above
            key={i}
            className={cn(
              // A ListRow's box and gap: no rules, inset to the panel's
              // gutter.
              "flex min-h-8 gap-3",
              ROW_GAP,
              compact ? "items-center py-1" : "items-start py-2",
              inset && "mx-2 px-2",
            )}
          >
            {/* Each bar in its line's box, a 14px line then a 12px one, so
                the row is as tall as the one that replaces it: 54px and
                its gap, or a compact row's 32. */}
            {compact ? null : (
              <span className="flex h-5 shrink-0 items-center">
                <Skeleton className="size-2 rounded-full" />
              </span>
            )}
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="flex h-5 items-center">
                <Skeleton className="h-3" style={{ width }} />
              </span>
              {compact ? null : (
                <span className="mt-0.5 flex h-4 items-center">
                  <Skeleton className="h-2.5 w-1/3" />
                </span>
              )}
            </div>
            {compact ? null : (
              <span className="flex h-5 shrink-0 items-center">
                <Skeleton className="h-3 w-12" />
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** A page loading: its title and status line over a list of rows. */
function PageSkeleton({
  rows = 4,
  label = "Loading",
  className,
}: {
  rows?: number;
  label?: string;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-label={label}
      data-slot="page-skeleton"
      className={cn("flex flex-col gap-4", className)}
    >
      <div className="flex flex-col gap-2 border-hairline border-b pb-3">
        <Skeleton className="h-4.5 w-48" />
        <Skeleton className="h-3 w-32" />
      </div>
      {/* One status for the page; the rows inside stay quiet. */}
      <div aria-hidden="true">
        <RowSkeleton rows={rows} inset={false} />
      </div>
    </div>
  );
}

export { PageSkeleton, RowSkeleton, Skeleton };
