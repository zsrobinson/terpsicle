import { cn } from "cn";
import { type CreditSegment, PROGRESS_LABELS } from "~/core/four-year/credits";
import type { FourYearTermStatus } from "~/core/schema/four-year";
import { RADIUS } from "~/ui/radius";

// How far along something is, as the degree audit colors it: complete, in
// progress, planned (styles.css `--status-*`). The credit meter's segments
// and a dot beside a row's words, never without them.

const FILL: Record<FourYearTermStatus, string> = {
  done: "bg-status-complete",
  "in-progress": "bg-status-in-progress",
  planned: "bg-status-planned",
};

/**
 * A state's dot. Null is what the plan doesn't have yet: an open ring, not a
 * warning, since it's still a choice. `unknown` keeps the dot's room while
 * nothing can be said.
 */
export function StatusDot({
  status,
}: {
  status: FourYearTermStatus | null | "unknown";
}) {
  return (
    <span
      aria-hidden="true"
      data-status={status ?? "none"}
      className={cn(
        "block size-2",
        RADIUS.dot,
        status === null
          ? "border border-control-line"
          : status === "unknown"
            ? "invisible"
            : FILL[status],
      )}
    />
  );
}

/**
 * The credits toward 120 in one bar: complete, in progress and planned, then
 * the empty track for what's left. The page shows between two segments, so
 * they're told apart by more than their hues. One credit is under a pixel of
 * it, so a segment is never too narrow to see beside that gap.
 */
export function CreditMeter({
  segments,
  className,
}: {
  segments: readonly CreditSegment[];
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      data-credit-meter=""
      className={cn(
        "forced-track flex h-1.5 overflow-hidden bg-hover",
        RADIUS.mark,
        className,
      )}
    >
      {segments.map(({ status, share }) => (
        <span
          key={status}
          data-status={status}
          className={cn(
            "forced-fill min-w-1.5 border-bg border-r-2 transition-[width] duration-(--dur-slow) ease-out last:border-r-0",
            FILL[status],
          )}
          style={{ width: `${share * 100}%` }}
        />
      ))}
    </span>
  );
}

/** The meter's key in one line, for a page without Progress beside it. */
export function CreditLegend({ className }: { className?: string }) {
  return (
    <ul
      aria-label="What the credit bar's colors mean"
      className={cn("emph-secondary flex flex-wrap gap-x-4 text-xs", className)}
    >
      {(["done", "in-progress", "planned"] as const).map((status) => (
        <li key={status} className="flex items-center gap-1.5">
          <StatusDot status={status} />
          {PROGRESS_LABELS[status]}
        </li>
      ))}
    </ul>
  );
}
