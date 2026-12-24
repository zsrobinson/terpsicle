import { useCallback } from "react";
import { detectProblems, sortProblems } from "~/core/problems";
import type { PlanCourse, TermId } from "~/core/schema";
import {
  useCurrentPlan,
  useSeatsSettled,
  useTermCatalog,
  useTravel,
} from "~/state/hooks";

/** The same verdict in the list and the preview. Neither offers fixes, so
 * don't search for replacement sections for every option. A new schedule
 * doesn't inherit the current one's registration ticks. */
export function useOptionProblems(termId: TermId | null) {
  const current = useCurrentPlan();
  const catalog = useTermCatalog(termId);
  const { travel, campus } = useTravel();
  const seatsFrozen = useSeatsSettled(termId);
  return useCallback(
    (courses: PlanCourse[]) => {
      if (!current || !catalog) return [];
      return sortProblems(
        detectProblems({
          plan: { ...current.plan, courses, registered: [] },
          index: catalog.index,
          blocks: current.blocks,
          travel,
          campus,
          seats: catalog.seats?.seats ?? null,
          seatsFrozen,
          changes: catalog.changes?.changes ?? [],
        }).filter((p) => p.severity !== "info"),
      );
    },
    [current, catalog, travel, campus, seatsFrozen],
  );
}
