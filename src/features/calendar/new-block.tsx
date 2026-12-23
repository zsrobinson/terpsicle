import { cn } from "cn";
import type { CSSProperties } from "react";
import { DAYS, type Day } from "~/core/schema";
import { DAY_SHORT_NAMES, formatTimeRange } from "~/core/time";
import { RADIUS } from "~/ui/radius";

// Drag to block time (SPEC §3.3, §3.8): the outline while dragging, then a
// small popup asking for a label. A block is labeled time and nothing else:
// no place, no notes (DESIGN §5: don't over-model).

/**
 * Blocks snap to 15 minutes. Classes sit on 5-minute marks, but a block is
 * rough personal time, and 15-minute steps are easy to hit with a pointer.
 */
export const BLOCK_SNAP = 15;

export interface BlockDraft {
  days: readonly Day[];
  start: number;
  end: number;
}

/** The time under the pointer, snapped, inside the grid's hours. */
export function snapMinute(
  minute: number,
  bounds: { start: number; end: number },
): number {
  const snapped = Math.round(minute / BLOCK_SNAP) * BLOCK_SNAP;
  return Math.min(bounds.end, Math.max(bounds.start, snapped));
}

/** Days between two columns, in week order, whichever way the drag went. */
export function daysBetween(
  columns: readonly Day[],
  a: number,
  b: number,
): Day[] {
  const lo = Math.max(0, Math.min(a, b));
  const hi = Math.min(columns.length - 1, Math.max(a, b));
  return columns.slice(lo, hi + 1);
}

export function draftLabel(draft: BlockDraft): string {
  const days = DAYS.filter((d) => draft.days.includes(d))
    .map((d) => DAY_SHORT_NAMES[d])
    .join(", ");
  return `${days} · ${formatTimeRange(draft.start, draft.end)}`;
}

/**
 * The outline of the time being blocked, in one day column, with the range it
 * covers drawn in it as it grows. `range` only in the drag's first day.
 */
export function DraftOutline({
  style,
  range,
}: {
  style: CSSProperties;
  range?: { start: number; end: number };
}) {
  return (
    <div
      aria-hidden="true"
      data-draft-outline=""
      className={cn(
        "pointer-events-none absolute z-30 overflow-hidden border-[1.5px] border-fg/60 bg-accent-soft",
        RADIUS.block,
      )}
      style={style}
    >
      {range ? (
        <span
          data-draft-range=""
          className="tnum block truncate px-1.5 pt-1.5 font-medium text-fg text-xs"
        >
          {formatTimeRange(range.start, range.end)}
        </span>
      ) : null}
    </div>
  );
}
