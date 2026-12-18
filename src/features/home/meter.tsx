import { cn } from "cn";
import type { CourseColor } from "~/core/schema";
import { dotStyle } from "~/features/calendar/tint";
import { RADIUS } from "~/ui/radius";
import { Skeleton } from "~/ui/skeleton";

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
  figure,
  className,
}: {
  value: number;
  max: number;
  /** What it says: "3 of 5 done", "30 of 120 credits". */
  words: string;
  color?: CourseColor | null;
  /** The student's figure it shows, for the gate's repeat check. */
  figure?: string;
  className?: string;
}) {
  const share = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <span
      // A block, not inline: an inline meter sits on its row's 24px line by
      // its first line's baseline, which its placeholder doesn't have, so
      // the two stood 2px apart (26px, then 28).
      className={cn("flex flex-col items-end gap-1", className)}
      data-home-meter=""
    >
      <span className="tnum text-sm" data-figure={figure}>
        {words}
      </span>
      <span
        aria-hidden="true"
        className={cn(
          "forced-track h-1.5 w-16 overflow-hidden bg-hover",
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
    </span>
  );
}

/**
 * A meter while its figure loads, in its shape: a line of words' height
 * (text-sm's 20px) over the bar, 30px in all, so the meter lands in place
 * (review round 18: a 12px placeholder, then "104 of 120 credits" over its
 * bar 26px tall, moving the row 7px). `words` is as wide as it'll likely
 * say.
 */
export function HomeMeterSkeleton({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("flex flex-col items-end gap-1", className)}
    >
      <span className="flex h-5 items-center">
        <Skeleton className="h-3 w-26" />
      </span>
      <Skeleton className={cn("h-1.5 w-16", RADIUS.mark)} />
    </span>
  );
}
