import { BookmarkPlus, Layers, Search } from "lucide-react";
import { Mark } from "~/components/brand/mark";
import { missingFromPlan } from "~/core/four-year/handoff";
import type { Plan } from "~/core/schema";
import { listWords } from "~/core/words";
import { addFromFourYear } from "~/features/plan-handoff/handoff";
import {
  fourYearLinkDb,
  readFourYearColumn,
  useLiveQuery,
} from "~/state/four-year-link";
import { useActiveTerm } from "~/state/hooks";
import { Card } from "~/ui/card";
import { type EmptyAction, EmptyState } from "~/ui/empty-state";
import { chooseFirstVisitPath } from "./actions";

// An empty plan's first visit (SPEC §3.2; docs/PRODUCT-MODEL.md §4.4 rule
// 11): the kit's empty state on the canvas, centered over the faint week
// it'll fill, with nothing behind it. Two ways in, Search filled and
// Generate outline beside it: equally reachable, not equally loud (rule 7).
// When the four-year plan has this term's courses, adding them is the one
// step, and Search steps back to the outline (docs/V3.md §2.12).

const SEARCH: EmptyAction = {
  label: "Search for a course",
  icon: <Search aria-hidden="true" />,
  hint: "Open Search",
  shortcut: "/",
  onClick: () => chooseFirstVisitPath("build"),
};

const GENERATE: EmptyAction = {
  label: "Generate schedules",
  icon: <Layers aria-hidden="true" />,
  hint: "Open Generate",
  shortcut: "6",
  onClick: () => chooseFirstVisitPath("generate"),
};

/** The most course codes the four-year button names before counting the rest. */
const CODES_SHOWN = 3;

export function FirstVisit({ plan }: { plan: Plan }) {
  const fromFourYear = useFourYearCourses(plan);
  const add: EmptyAction | null =
    fromFourYear.length > 0
      ? {
          label: `Add ${listWords(fromFourYear, CODES_SHOWN)}`,
          icon: <BookmarkPlus aria-hidden="true" />,
          hint: `Bookmark ${fromFourYear.length === 1 ? "it" : "them"} in ${plan.name}. You can undo this`,
          onClick: () => addFromFourYear(plan.id, fromFourYear),
        }
      : null;
  return (
    // On the kit's card, so the week's column rules behind it never run
    // through its words (review round 16).
    <Card data-testid="first-visit" className="pointer-events-auto max-w-md">
      <EmptyState
        align="center"
        headingLevel={2}
        mark={<Mark id="schedule" size={40} />}
        title={`${plan.name} is empty`}
        line={
          add
            ? "From your four-year plan"
            : "Search for a course, or tell Generate what you need."
        }
        primary={add ?? SEARCH}
        secondary={add ? SEARCH : GENERATE}
      />
    </Card>
  );
}

/**
 * This term's courses in the four-year plan, in this browser, that the plan
 * doesn't have. None for a term Testudo has dropped: that plan is history.
 */
function useFourYearCourses(plan: Plan) {
  const { termId } = plan;
  const column = useLiveQuery(termId, () =>
    readFourYearColumn(fourYearLinkDb(), termId),
  );
  const archived = useActiveTerm().term?.status === "archived";
  if (!column?.hasDoc || archived) return [];
  return missingFromPlan(column.courses, plan);
}
