import { MessageText } from "~/components/message-text";
import { OfferingStrip } from "~/components/offering-strip";
import {
  ProblemAction,
  ProblemFixButton,
  ProblemList,
  ProblemRow,
  ProblemsClear,
} from "~/components/problem-list";
import { offeringRecord, offeringStrip } from "~/core/history/offering-pattern";
import { problemCountFacts } from "~/core/problems/count-words";
import type { FourYearProblem } from "~/core/schema/four-year";
import { track } from "~/lib/analytics";
import { Button } from "~/ui/button";
import { RowSkeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import { applyFix, removeEntries } from "./actions";
import { CoursesMissing } from "./courses-missing";
import { useModel, usePlanNav, useProblemCounts } from "./model";
import { PlanView } from "./views";

// The Problems tab (V3 §2.8): prerequisites out of order, light semesters,
// repeats, codes Testudo doesn't know, courses not offered lately or in a
// term they usually aren't (with their offering strip). All of it
// information: nothing blocks a move, nothing turns red. A fix is offered
// only when it makes no new problem, and Undo takes it back. The list, its
// bands and its rows are the scheduler's (~/components/problem-list).

/** Brings a problem's first subject into view: its block, or its semester. */
function reveal(problem: FourYearProblem) {
  const [subject] = problem.subjects;
  if (!subject) return;
  const selector =
    subject.kind === "entry"
      ? `[data-entry-id="${subject.entryId}"]`
      : `[data-term="${subject.term}"]`;
  const element = document.querySelector<HTMLElement>(selector);
  // Reduce Motion makes a scripted scroll instant (docs/ACCESSIBILITY.md).
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  element?.scrollIntoView({
    block: "nearest",
    behavior: still ? "instant" : "smooth",
  });
  element?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
}

function Row({ problem }: { problem: FourYearProblem }) {
  const { doc, offerings } = useModel();
  const nav = usePlanNav();
  const [subject] = problem.subjects;
  const entry =
    subject?.kind === "entry"
      ? doc.entries.find((e) => e.id === subject.entryId)
      : undefined;
  const term = subject?.kind === "term" ? subject.term : entry?.term;
  // A code Testudo dropped: its course info is in the course's drill-in.
  const describe =
    problem.kind === "unknown-course" && entry?.kind === "course"
      ? entry.code
      : null;
  // Credit Testudo gave as "CHEM 1XX": what it counts as is in its drill-in.
  const credit =
    problem.kind === "unmatched-credit" && entry?.kind === "credit"
      ? entry
      : null;
  // A course's offering pattern at a glance: "every spring" without dates.
  const offering =
    problem.kind === "unlikely-term" && entry?.kind === "course"
      ? offerings?.courses.get(entry.code)
      : undefined;
  return (
    <ProblemRow
      severity={problem.severity}
      testId={`problem-${problem.kind}`}
      title={<MessageText message={problem.title} />}
      onOpen={() => {
        track("four_year_problem_opened", { kind: problem.kind });
        // The phone shows one semester: switch to the problem's.
        if (term !== undefined) nav.go({ semester: term });
        requestAnimationFrame(() => reveal(problem));
      }}
      detail={<MessageText message={problem.detail} />}
      extra={
        offering && offerings ? (
          <OfferingStrip
            className="flex"
            cells={offeringStrip({
              offered: offering.offered,
              recorded: offerings.recorded,
              now: offerings.now,
            })}
            label={
              offeringRecord(offering.summary) ??
              "When it was offered, fall and spring"
            }
          />
        ) : null
      }
      actions={
        problem.fix || describe || credit ? (
          <>
            {problem.fix ? (
              <ProblemFixButton
                label={problem.fix.label}
                onApply={() => applyFix(doc, problem)}
              />
            ) : null}
            {describe ? (
              <ProblemAction
                tooltip={`Say what ${describe} was: its title, credits, GenEds and what it counts as`}
                opens={`course:${describe}`}
                onClick={() =>
                  nav.go(
                    { course: describe, credit: undefined },
                    { drill: true },
                  )
                }
              >
                Add course info
              </ProblemAction>
            ) : null}
            {credit ? (
              <ProblemAction
                tooltip={`Say which UMD course ${credit.title} counts as, if any`}
                opens={`credit:${credit.id}`}
                onClick={() =>
                  nav.go(
                    { credit: credit.id, course: undefined },
                    { drill: true },
                  )
                }
              >
                Choose what it counts as
              </ProblemAction>
            ) : null}
          </>
        ) : null
      }
    />
  );
}

/** Removals Problems can do in one tap: the later of each repeat, and unneeded placeholders. */
const BULK: readonly {
  kind: FourYearProblem["kind"];
  label: (n: number) => string;
  tooltip: string;
  done: (n: number) => string;
}[] = [
  {
    kind: "repeated-course",
    label: (n) => `Remove the ${n} planned repeats`,
    tooltip:
      "Takes out the later copy of each course you have twice, keeping the one you took or planned first",
    done: (n) => `Removed ${n} planned repeats`,
  },
  {
    kind: "unneeded-placeholder",
    label: (n) => `Remove the ${n} unneeded placeholders`,
    tooltip:
      "Takes out GenEd placeholders for categories your courses already cover",
    done: (n) => `Removed ${n} GenEd placeholders`,
  },
];

function BulkFixes({ problems }: { problems: readonly FourYearProblem[] }) {
  const { doc } = useModel();
  const rows = BULK.map((b) => ({
    ...b,
    ids: problems.flatMap((p) =>
      p.kind === b.kind && p.fix?.kind === "remove" ? [p.fix.entryId] : [],
    ),
  })).filter((b) => b.ids.length >= 2);
  if (rows.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2 px-4 py-3">
      {rows.map((b) => (
        <WithTooltip key={b.kind} label={b.tooltip}>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              removeEntries(doc, b.kind, b.ids, b.done(b.ids.length))
            }
          >
            {b.label(b.ids.length)}
          </Button>
        </WithTooltip>
      ))}
    </div>
  );
}

/** The list clear of the header's rule, as Schedule's Problems is. */
const LIST = "pt-2 pb-6";

export function ProblemsPanel() {
  const { problems, problemsState } = useModel();
  // What's known is still worth fixing; that it's all there is can't be said.
  const missing =
    problemsState === "missing" ? (
      <CoursesMissing
        className="px-4"
        message="Some of your courses didn't load, so we can't check the whole plan. Check your connection and try again."
      />
    ) : null;
  if (problems.length === 0)
    return (
      missing ?? (
        <ProblemsClear>
          Courses out of order, repeats and light semesters show up here.
        </ProblemsClear>
      )
    );
  return (
    <div className={LIST}>
      {missing}
      <BulkFixes problems={problems} />
      <ProblemList
        problems={problems}
        row={(problem) => <Row key={problem.id} problem={problem} />}
      />
    </div>
  );
}

/** The Problems view, on its route (`/plan/problems`). */
export function ProblemsView() {
  const { problemsState } = useModel();
  const facts = problemCountFacts(useProblemCounts());
  return (
    <PlanView
      tab="problems"
      facts={problemsState === "ready" && facts.length > 0 ? facts : undefined}
    >
      {/* Credits and prerequisites are the catalog's: until the plan's courses
          are in, rows on the way, not "No problems" or a list that's about to
          change. */}
      {problemsState === "checking" ? (
        <div className={LIST}>
          <RowSkeleton label="Checking your plan" />
        </div>
      ) : (
        <ProblemsPanel />
      )}
    </PlanView>
  );
}
