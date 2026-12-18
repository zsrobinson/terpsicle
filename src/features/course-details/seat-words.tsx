import { Fragment } from "react";
import type { SectionKey } from "~/core/schema";
import {
  type SeatStatus,
  type SeatsMap,
  seatCounts,
  seatStatus,
} from "~/core/seats";
import { TONE_TEXT } from "~/lib/emphasis";

/** The open count's color; the rest of the seats' words stay muted. */
const OPEN_TONE: Record<SeatStatus["level"], string | undefined> = {
  open: undefined,
  low: TONE_TEXT.warn,
  full: TONE_TEXT.error,
  unknown: undefined,
};

/** Testudo's seat words on a meta line, only the count that matters in color: "Seats 36 · Open 0 · Waitlist 9". */
export function SeatWords({
  seats,
  sectionKey,
}: {
  seats: SeatsMap | null;
  sectionKey: SectionKey;
}) {
  const status = seatStatus(seatCounts(seats, sectionKey));
  return (
    <span className="tnum text-muted text-xs" data-seat-level={status.level}>
      {status.words.split(" · ").map((part, i) => (
        <Fragment key={part}>
          {i > 0 ? " · " : null}
          <span
            className={
              part.startsWith("Open ") ? OPEN_TONE[status.level] : undefined
            }
          >
            {part}
          </span>
        </Fragment>
      ))}
    </span>
  );
}
