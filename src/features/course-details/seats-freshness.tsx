import type { TermId } from "~/core/schema";
import {
  type SeatsFreshnessState,
  useNow,
  useSeatsFreshness,
} from "~/state/data-hooks";
import { WithTooltip } from "~/ui/tooltip";

const FRESHNESS_TIP: Record<SeatsFreshnessState, string> = {
  loading: "",
  live: "Testudo's own seat counts, checked every few minutes",
  offline: "You're offline: these are the last seat counts saved here",
  archived: "Past terms keep the seat counts they had at the end",
  unknown: "Testudo hasn't given seat counts for this term yet",
};

/**
 * How recent Testudo's count must be for the live dot. Overnight and between
 * registration windows Testudo can go hours without a new count: still the
 * latest there is, but "Seats as of 7 hours ago" in green read as live.
 */
export const LIVE_DOT_MS = 60 * 60_000;

/** "Seats as of 2 minutes ago", from Testudo's own time when it gave one. */
export function SeatsFreshness({ termId }: { termId: TermId }) {
  const fresh = useSeatsFreshness(termId);
  const now = useNow();
  if (!fresh.text) return null;
  const recent =
    fresh.state === "live" &&
    fresh.asOf !== null &&
    now - Date.parse(fresh.asOf) <= LIVE_DOT_MS;
  return (
    <WithTooltip label={FRESHNESS_TIP[fresh.state]}>
      <span className="flex shrink-0 items-center gap-1.5 text-xs text-faint">
        {recent ? (
          <span
            aria-hidden="true"
            data-testid="seats-live"
            className="size-1.5 rounded-full bg-ok"
          />
        ) : null}
        {fresh.text}
      </span>
    </WithTooltip>
  );
}

/**
 * The freshness line, right-aligned above a list of seat counts: course
 * details' sections, Courses, Register, a generated plan's courses and
 * Problems. Every count says when Testudo gave it.
 */
export function SeatsFreshnessRow({ termId }: { termId: TermId }) {
  return (
    <div className="flex h-7 shrink-0 items-center justify-end px-4">
      <SeatsFreshness termId={termId} />
    </div>
  );
}
