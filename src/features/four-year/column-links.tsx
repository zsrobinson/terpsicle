import { Link } from "@tanstack/react-router";
import { cn } from "cn";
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

const LINK = cn(
  "inline-flex h-7 shrink-0 items-center font-medium text-fg underline-offset-2 hover:underline max-md:h-11",
  RADIUS.control,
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
  return (
    <>
      <WithTooltip
        label={
          linked
            ? `Open ${linked.name}, your main plan for ${term}, in Schedule`
            : `Start a ${term} schedule with this semester's courses`
        }
      >
        <Link
          to="/schedule/courses"
          search={{ term: termId, from: "plan" }}
          onClick={() => crossLinkClicked("plan", "schedule")}
          className={LINK}
        >
          <IntegrationLabel product="schedule" />
        </Link>
      </WithTooltip>
      {short ? (
        <span
          data-testid="linked-plan-count"
          className="tnum min-w-0 text-muted"
        >
          {short}
        </span>
      ) : null}
    </>
  );
}

/** The semester in progress: its deadlines. */
function ViewTodos() {
  return (
    <WithTooltip label="What's due, from ELMS">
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
    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 pb-2 text-xs">
      {schedule ? <ViewSchedule termId={termId} /> : null}
      {todos ? <ViewTodos /> : null}
    </div>
  );
}
