import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { useId } from "react";
import { IntegrationLabel } from "~/components/brand/integration-label";
import { termLabel } from "~/core/catalog/terms";
import {
  fourYearColumnFor,
  placedInPlan,
  sectionsLine,
} from "~/core/four-year/handoff";
import type { TermId } from "~/core/schema";
import type { FourYearTerm } from "~/core/schema/four-year";
import { useAccount } from "~/features/auth/account-store";
import { crossLinkClicked } from "~/lib/cross-link";
import { readMainPlan, useLiveQuery } from "~/state/four-year-link";
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";
import { fourYearDb, useFourYearFacts } from "./data";
import { useModel } from "./model";

// A semester card's foot (docs/PRODUCT-MODEL.md §3, the four-year grid):
// the other direction of the zoom, to the same term in Schedule. Only for
// terms Testudo lists, since only they have sections: Schedule's mark and
// "View schedule", which makes or opens the term's main plan (docs/V3.md
// §2.12), with "2 of 4 have sections in Plan A" while that plan is short,
// read live from IndexedDB, so placing a section in another tab updates
// it. The Now term also has "View todos", while Todo is on, listed or not
// (Todo reads ELMS, not Testudo). Schedule's
// term menu ends with "View four-year plan", the way back.

// Items of the card's list: the card's gliding fill is their hover, at
// the rows' corner (docs/RULES.md §3, §8), with the rows' 8px padding.
// Row actions, as "Add a course" is: each a row of the card's list, as
// wide as it, 28px, the rows' corner (RULES §3), so the fill slides from
// one to the next and never meets empty space beside a short link (review
// r8: it faded between "Add a course" and "View schedule").
const LINK = cn(
  "flex h-7 w-full min-w-0 items-center gap-2 px-2 font-medium text-fg max-md:h-11",
  RADIUS.row,
);

/**
 * What a semester's foot holds: View schedule for a term Testudo lists, and
 * View todos on the Now term while Todo is on (Todo doesn't wait on
 * Testudo). Until the term list is in, the Now and Next semesters stand in
 * for what Testudo lists (they almost always are), so the cards' first
 * paint is the one they keep.
 */
export function useFoot(
  term: FourYearTerm,
  { now, next }: { readonly now: boolean; readonly next: boolean },
): { readonly schedule: boolean; readonly todos: boolean } {
  const listed = useFourYearFacts((s) => s.listedTermIds);
  const known = useFourYearFacts((s) => s.latestTermId !== null);
  const todoOn = useAccount((s) => s.flags.todo);
  if (term === "before") return { schedule: false, todos: false };
  return {
    schedule: known ? listed.has(term) : now || next,
    todos: now && todoOn,
  };
}

/** "View schedule", with its count while the main plan is short. */
function ViewSchedule({ termId }: { termId: TermId }) {
  const { doc } = useModel();
  const db = fourYearDb();
  const main = useLiveQuery(db ? termId : null, () =>
    db ? readMainPlan(db, termId) : Promise.resolve(null),
  );
  const linked = main?.plan ?? null;
  const { courses } = fourYearColumnFor(doc, termId);
  const short = linked
    ? sectionsLine(linked.name, placedInPlan(courses, linked))
    : null;
  const term = termLabel(termId);
  const countId = useId();
  return (
    <WithTooltip
      // Under the card, not over its "Add a course".
      side="bottom"
      label={
        linked
          ? `Open ${linked.name}, your main schedule for ${term}, in Schedule`
          : `Start a ${term} schedule with this semester's courses`
      }
    >
      <Link
        to="/schedule/courses"
        search={{ term: termId, from: "plan" }}
        onClick={() => crossLinkClicked("plan", "schedule")}
        aria-describedby={short ? countId : undefined}
        className={LINK}
      >
        <IntegrationLabel product="schedule" className="shrink-0" />
        {short ? (
          // In the row, so the row is one target; out of its name, which
          // stays "View schedule", and read as its description.
          <span
            id={countId}
            aria-hidden="true"
            data-testid="linked-plan-count"
            className="tnum min-w-0 truncate font-normal text-muted"
          >
            {short}
          </span>
        ) : null}
      </Link>
    </WithTooltip>
  );
}

/** The semester in progress: its deadlines. */
function ViewTodos() {
  return (
    <WithTooltip label="What's due, from ELMS" side="bottom">
      <Link
        to="/todo"
        onClick={() => crossLinkClicked("plan", "todo")}
        className={LINK}
      >
        <IntegrationLabel product="todo" />
      </Link>
    </WithTooltip>
  );
}

/**
 * The foot: quiet links under "Add a course", lined up with the courses'
 * dots, with no rule above them (the card is one object; a rule would make
 * the foot a second one).
 */
export function SemesterFoot({
  termId,
  schedule,
  todos,
}: {
  termId: TermId;
  /** A term Testudo lists: View schedule. */
  schedule: boolean;
  /** The Now term, while Todo is on: View todos. */
  todos: boolean;
}) {
  if (!schedule && !todos) return null;
  return (
    // 4px in, so the links' words, inside their own 8px, line up with the
    // courses' dots; a row each, 4px apart as the list's rows are (RULES §6).
    <div className="flex flex-col gap-1 px-1 pb-1 text-xs">
      {schedule ? <ViewSchedule termId={termId} /> : null}
      {todos ? <ViewTodos /> : null}
    </div>
  );
}
