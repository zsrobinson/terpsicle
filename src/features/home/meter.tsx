import { cn } from "cn";
import type { CourseColor } from "~/core/schema";
import { dotStyle } from "~/features/calendar/tint";
import { RADIUS } from "~/ui/radius";

// A share done, as words over a thin bar (the seat meter's look, SPEC
// §3.4): a class's week in "This week", the four-year plan's credits. The
// words carry the meaning; the bar is for the eye, so it's hidden from
// screen readers. A class's bar wears the course's dot color, as in
// Todo's side panel; anything else is ink.

export function HomeMeter({
  value,
  max,
  words,
  color = null,
  className,
}: {
  value: number;
  max: number;
  /** What it says: "3 of 5 done". */
  words: string;
  color?: CourseColor | null;
  className?: string;
}) {
  return (
    <span
      // A block, not inline: an inline meter sits on its row's 24px line by
      // its first line's baseline, which its placeholder doesn't have, so
      // the two stood 2px apart (26px, then 28).
      className={cn("flex flex-col items-end gap-1", className)}
      data-home-meter=""
    >
      <span className="tnum text-sm">{words}</span>
      <MeterBar value={value} max={max} color={color} />
    </span>
  );
}

/** The bar alone, where the words are the row's own. */
export function MeterBar({
  value,
  max,
  color = null,
}: {
  value: number;
  max: number;
  color?: CourseColor | null;
}) {
  const share = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "forced-track block h-1.5 w-16 overflow-hidden bg-hover",
        RADIUS.mark,
      )}
    >
      <span
        className={cn(
          "forced-fill block h-full",
          RADIUS.mark,
          !color && "bg-fg",
        )}
        style={{
          width: `${Math.round(share * 100)}%`,
          ...(color ? dotStyle(color) : {}),
        }}
      />
    </span>
  );
}
