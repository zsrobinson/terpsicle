import { cn } from "cn";
import type { SectionKey } from "~/core/schema";
import { type SeatsMap, seatCounts, seatStatus } from "~/core/seats";
import { SeatWords } from "~/features/course-details/seat-words";
import { RADIUS } from "~/ui/radius";

// Seats as a meter plus Testudo's own words (SPEC §3.4): "Seats 36 · Open 12 ·
// Waitlist 0". The words are `SeatWords`, as course details and Register say
// them, so only the open count takes a color. The meter is the same gray at
// any level and the warning's only where it's full: the one bar that is the problem.

/** One width down a list, whatever the words beside it: a shorter one in a narrow row. */
const METER = "w-12 shrink-0 @max-sm:w-8";

export function SeatMeter({
  seats,
  sectionKey,
  meter = true,
  stacked = false,
  line = false,
  className,
}: {
  /** The seats file's map, or null before it loads. */
  seats: SeatsMap | null;
  sectionKey: SectionKey;
  /** False shows the words alone (tight rows). */
  meter?: boolean;
  /** Words over the meter, right-aligned: a list row's trail column. */
  stacked?: boolean;
  /** A row's own line, the words whole. */
  line?: boolean;
  className?: string;
}) {
  const status = seatStatus(seatCounts(seats, sectionKey));
  return (
    <span
      className={cn(
        line ? "flex min-w-0" : "inline-flex shrink-0",
        stacked ? "flex-col-reverse items-end gap-1" : "items-center gap-2",
        className,
      )}
      data-seat-level={status.level}
    >
      {meter && status.filled !== null ? (
        <span
          aria-hidden="true"
          className={cn(
            // The track is a hairline's gray, not the hover's: on a hovered
            // or current row (bg-hover) it would vanish and the bar shrink.
            "forced-track h-1 overflow-hidden bg-hairline-strong",
            METER,
            RADIUS.mark,
          )}
        >
          <span
            className={cn(
              "forced-fill block h-full",
              RADIUS.mark,
              status.level === "full" ? "bg-warn" : "bg-fg/35",
            )}
            style={{ width: `${Math.round(status.filled * 100)}%` }}
          />
        </span>
      ) : meter && seats === null ? (
        // The bar's place while the seats load, so the words beside it never
        // jump right as it comes.
        <span
          aria-hidden="true"
          data-seat-bar-room=""
          className={cn("invisible h-1", METER)}
        />
      ) : null}
      <SeatWords
        seats={seats}
        sectionKey={sectionKey}
        className={line ? "shrink-0 whitespace-nowrap" : undefined}
      />
    </span>
  );
}
