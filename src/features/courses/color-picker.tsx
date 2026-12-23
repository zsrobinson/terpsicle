import { cn } from "cn";
import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  COURSE_COLOR_LABELS,
  COURSE_PALETTE,
  paintedColor,
} from "~/core/color";
import type { CourseCode, CourseColor } from "~/core/schema";
import { dotStyle } from "~/features/calendar/tint";
import { setCourseColor } from "~/features/schedule/actions";
import { useInView } from "~/features/schedule/schedule-view";
import { Popover, PopoverContent, PopoverTrigger } from "~/ui/popover";
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";

/** The dot's 24px box, pulled in 6px a side: the row lays out around 12px. */
const DOT_BOX = "-m-1.5 flex size-6 shrink-0 items-center justify-center";

/**
 * A course's color dot. Clicking it opens a small palette (SPEC §3.2); the
 * color is per course, the same in every plan and term, and undoable.
 * `readOnly` (the shared view) shows the dot without the palette.
 */
export function CourseColorPicker({
  courseCode,
  color,
  readOnly = false,
  tabStop = true,
}: {
  courseCode: CourseCode;
  color: CourseColor;
  readOnly?: boolean;
  /** false where what's beside it has Color too (a row's ⋯). */
  tabStop?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const dot = (
    <span
      aria-hidden="true"
      className={cn("block size-2", RADIUS.dot)}
      style={dotStyle(color)}
    />
  );
  // A shared view's dot sits in the button's own box, so a shared row lays out
  // as your own does.
  if (readOnly) return <span className={DOT_BOX}>{dot}</span>;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <WithTooltip label={`Change ${courseCode}'s color`}>
        <PopoverTrigger
          render={
            <button
              type="button"
              tabIndex={tabStop ? undefined : -1}
              aria-label={`${courseCode} color: ${COURSE_COLOR_LABELS[color]}`}
              className={cn(
                DOT_BOX,
                "transition-colors hover:bg-hover aria-expanded:bg-hover",
                RADIUS.control,
              )}
            />
          }
        >
          {dot}
        </PopoverTrigger>
      </WithTooltip>
      <PopoverContent className="w-auto p-2" aria-label="Course colors">
        <CloseOnMove close={() => setOpen(false)} />
        <div className="grid grid-cols-6 gap-1.5">
          {COURSE_PALETTE.map((c) => (
            <Swatch
              key={c}
              color={c}
              selected={c === paintedColor(color)}
              onPick={() => {
                setCourseColor(courseCode, c);
                setOpen(false);
              }}
            />
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/**
 * Closes the palette when another tool or drill-in opens: a tool's key (`2`)
 * works from inside it, and its dot is then behind that tool. In the palette,
 * so a row's dot doesn't draw again on every switch.
 */
function CloseOnMove({ close }: { close: () => void }) {
  const view = useInView((v) => JSON.stringify([v.tab, v.drill]));
  const opened = useRef(view);
  useEffect(() => {
    if (view !== opened.current) close();
  }, [view, close]);
  return null;
}

export function Swatch({
  color,
  selected,
  onPick,
}: {
  color: CourseColor;
  selected: boolean;
  onPick: () => void;
}) {
  return (
    <WithTooltip label={COURSE_COLOR_LABELS[color]}>
      <button
        type="button"
        aria-pressed={selected}
        aria-label={COURSE_COLOR_LABELS[color]}
        onClick={onPick}
        className={cn(
          "flex size-6 items-center justify-center ring-offset-2 ring-offset-raised transition-shadow hover:ring-2 hover:ring-hairline-strong",
          RADIUS.control,
          selected && "ring-2 ring-fg/70 hover:ring-fg/70",
        )}
        style={dotStyle(color)}
      >
        {selected ? (
          <Check size={12} strokeWidth={3} className="text-bg" aria-hidden />
        ) : null}
      </button>
    </WithTooltip>
  );
}
