import { cn } from "cn";
import type { SectionKey } from "~/core/schema";
import {
  type SeatStatus,
  type SeatsMap,
  seatCounts,
  seatStatus,
} from "~/core/seats";
import { RADIUS } from "~/ui/radius";

// Seats as a meter plus Testudo's own words (SPEC §3.4): "Seats 36 · Open 12 ·
// Waitlist 0", "Seats 36 · Open 0 · Waitlist 9". Color only says how close to full it is; the words
// carry the meaning.

const BAR: Record<SeatStatus["level"], string> = {
  open: "bg-fg/35",
  low: "bg-warn",
  full: "bg-error",
  unknown: "bg-transparent",
};

const WORDS: Record<SeatStatus["level"], string> = {
  open: "text-muted",
  low: "text-warn",
  full: "text-error",
  unknown: "text-faint",
};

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
  /** A row's own line, the words whole: a narrow panel takes from the meter. */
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
            "forced-track h-1 w-12 min-w-6 overflow-hidden bg-hairline-strong",
            RADIUS.mark,
          )}
        >
          <span
            className={cn(
              "forced-fill block h-full",
              RADIUS.mark,
              BAR[status.level],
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
          className="invisible h-1 w-12 min-w-6"
        />
      ) : null}
      <span
        className={cn(
          "tnum text-xs",
          line && "shrink-0 whitespace-nowrap",
          WORDS[status.level],
        )}
      >
        {/* Each " · " held to the count before it, so where the words wrap
            no line starts with one. */}
        {status.words.replaceAll(" · ", "\u00a0· ")}
      </span>
    </span>
  );
}
