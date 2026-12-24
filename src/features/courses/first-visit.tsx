import { Bookmark } from "lucide-react";
import { useEffect, useState } from "react";
import { missingFromPlan } from "~/core/four-year/handoff";
import type { Plan } from "~/core/schema";
import { listWords } from "~/core/words";
import { addFromFourYear } from "~/features/plan-handoff/handoff";
import {
  UNREAD_ACCOUNT,
  useSyncStatus,
  useUnreadAccount,
} from "~/features/sync/status";
import { bootEmpty } from "~/lib/boot-hints";
import {
  fourYearLinkDb,
  readFourYearColumn,
  useLiveQuery,
} from "~/state/four-year-link";
import { useActiveTerm } from "~/state/hooks";
import type { EmptyAction } from "~/ui/empty-state";
import { chooseFirstVisitPath } from "./actions";
import { EmptySchedule, waysIn } from "./empty-schedule";

// An empty plan's first visit (SPEC §3.2; docs/PRODUCT-MODEL.md §4.4): the
// kit's empty state on the canvas, centered over the faint week it'll fill. Two
// ways in, Search filled and Generate outline beside it. When the four-year
// plan has this term's courses, adding them is the one step, and Search steps
// back to the outline (docs/V3.md §2.12).

const { search: SEARCH, generate: GENERATE } = waysIn(chooseFirstVisitPath);

/** The most course codes the four-year button names before counting the rest. */
const CODES_SHOWN = 3;

export function FirstVisit({ plan }: { plan: Plan }) {
  const { courses: fromFourYear, ready: planRead } = useFourYearCourses(plan);
  const unread = useUnreadAccount();
  const syncNow = useSyncStatus((s) => s.syncNow);
  // The Worker drew it where there was nothing to read: it stays.
  const [drawn] = useState(bootEmpty);
  const ready = drawn || (planRead && unread !== "reading");
  // Empty here isn't empty in the account: say so before "search for one".
  const failed: EmptyAction | null =
    unread === "failed" && syncNow
      ? { label: "Try again", hint: "Load them again", onClick: syncNow }
      : null;
  const add: EmptyAction | null =
    fromFourYear.length > 0
      ? {
          label: `Add ${listWords(fromFourYear, CODES_SHOWN)}`,
          icon: <Bookmark aria-hidden="true" />,
          hint: `Bookmark ${fromFourYear.length === 1 ? "it" : "them"} in ${plan.name}. You can undo this`,
          onClick: () => addFromFourYear(plan.id, fromFourYear),
        }
      : null;
  return (
    // Unseen till this browser's four-year plan has answered, so it comes once,
    // at its final size.
    <EmptySchedule
      name={plan.name}
      line={
        failed ? UNREAD_ACCOUNT : add ? "From your four-year plan" : undefined
      }
      primary={failed ?? add ?? SEARCH}
      secondary={failed || add ? SEARCH : GENERATE}
      ready={ready}
    />
  );
}

/**
 * This term's courses in the four-year plan, in this browser, that the plan
 * doesn't have. None for a term Testudo has dropped: that plan is history.
 */
function useFourYearCourses(plan: Plan): {
  courses: ReturnType<typeof missingFromPlan>;
  ready: boolean;
} {
  const { termId } = plan;
  const column = useLiveQuery(termId, () =>
    readFourYearColumn(fourYearLinkDb(), termId),
  );
  const archived = useActiveTerm().term?.status === "archived";
  // A browser whose IndexedDB never answers shows the card without them.
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), FOUR_YEAR_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);
  const ready = column !== undefined || archived || waited;
  if (!column?.hasDoc || archived) return { courses: [], ready };
  return { courses: missingFromPlan(column.courses, plan), ready };
}

/** How long the card waits for the four-year plan before showing without. */
const FOUR_YEAR_WAIT_MS = 2000;
