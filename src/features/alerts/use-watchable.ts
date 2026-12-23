import type { SectionKey, TermId } from "~/core/schema";
import { canWatchSeats, type seatCounts } from "~/core/seats";
import { useTermArchived } from "~/state/hooks";
import { useSeatWatch } from "./seat-watches";

/**
 * Whether a section's row has a seat bell: it's low or full, in a term whose
 * seats still change. A watched section keeps its bell after seats open up,
 * so "Watching" stays visible where it was set, and can be stopped there.
 */
export function useWatchable(
  termId: TermId,
  key: SectionKey,
  readOnly: boolean,
  counts: ReturnType<typeof seatCounts>,
): { bell: boolean; watching: boolean } {
  const watching = useSeatWatch(termId, key).kind === "watching";
  const archived = useTermArchived(termId);
  return {
    bell: !readOnly && (watching || (!archived && canWatchSeats(counts))),
    watching,
  };
}
