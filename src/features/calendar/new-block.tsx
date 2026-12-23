import { cn } from "cn";
import { type CSSProperties, useRef, useState } from "react";
import { EasternMark } from "~/components/eastern-mark";
import { DAYS, type Day } from "~/core/schema";
import { DAY_SHORT_NAMES, formatTimeRange } from "~/core/time";
import { addBlock } from "~/features/schedule/actions";
import { Button } from "~/ui/button";
import { ChipRadioGroup } from "~/ui/chip-radio-group";
import { Input } from "~/ui/input";
import { Popover, PopoverAnchor, PopoverContent } from "~/ui/popover";
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";

// Drag to block time (SPEC §3.3, §3.8): the outline while dragging, then a
// small popup asking for a label. A block is labeled time and nothing else:
// no place, no notes (DESIGN §5: don't over-model).

/**
 * Blocks snap to 15 minutes. Classes sit on 5-minute marks, but a block is
 * rough personal time ("lunch around noon"), and 15-minute steps are easy to
 * hit with a pointer and read cleanly ("12:15pm", not "12:05pm").
 */
export const BLOCK_SNAP = 15;

export const BLOCK_PRESETS = ["Lunch", "Work", "Gym", "Club"] as const;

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
 * The outline of the time being blocked, in one day column, with the range
 * it covers drawn in it as it grows (the times showed only in
 * the popup, after letting go). `range` only in the drag's first day.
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

/** The popup for a finished drag, anchored at the outline. */
export function NewBlockPopover({
  draft,
  anchorStyle,
  onDone,
}: {
  draft: BlockDraft;
  anchorStyle: CSSProperties;
  onDone: () => void;
}) {
  const [label, setLabel] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const save = (text: string) => {
    const clean = text.trim().slice(0, 40);
    if (!clean) return;
    addBlock(
      {
        label: clean,
        days: [...draft.days],
        start: draft.start,
        end: draft.end,
      },
      "drag",
    );
    onDone();
  };
  return (
    <Popover open onOpenChange={(open) => !open && onDone()}>
      <PopoverAnchor
        render={
          <div
            aria-hidden="true"
            className="pointer-events-none absolute"
            style={anchorStyle}
          />
        }
      />
      <PopoverContent
        side="right"
        align="start"
        className="w-60"
        aria-label="New block"
        // Focus the name field rather than the first preset.
        initialFocus={field}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            save(label);
          }}
        >
          <div className="tnum text-muted text-xs">
            {draftLabel(draft)}
            <EasternMark />
          </div>
          {/* No tooltip: the field is focused on open, and a focus tooltip
              would cover the time above it. The placeholder says it. */}
          <Input
            ref={field}
            aria-label="Name"
            value={label}
            maxLength={40}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="What's this time for?"
            className="mt-1.5"
          />
          {/* A preset fills the name; Add saves it, as a typed one. */}
          <ChipRadioGroup
            label="Suggested names"
            options={BLOCK_PRESETS.map((preset) => ({
              value: preset,
              label: preset,
              hint: `Name it "${preset}"`,
            }))}
            value={label}
            onValueChange={setLabel}
            className="mt-2"
          />
          <div className="mt-3 flex justify-end gap-1">
            <WithTooltip label="Don't add a block" shortcut="Esc">
              <Button type="button" variant="ghost" size="sm" onClick={onDone}>
                Cancel
              </Button>
            </WithTooltip>
            <WithTooltip label="Add this block" shortcut="↵">
              <Button
                type="submit"
                size="sm"
                disabled={!label.trim()}
                className={cn(!label.trim() && "opacity-50")}
              >
                Add block
              </Button>
            </WithTooltip>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
}
