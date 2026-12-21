import { cn } from "cn";
import { MessageText } from "~/components/message-text";
import { ListRow, PanelBody, PanelHeader, PanelNote } from "~/components/panel";
import { PROBLEM_ICON } from "~/components/problem-icons";
import {
  ProblemFixButton,
  ProblemList,
  ProblemRow,
  ProblemsClear,
} from "~/components/problem-list";
import {
  countBySeverity,
  fixesOfferedAbove,
  problemCountFacts,
} from "~/core/problems";
import type { Problem, ProblemFix, TermId } from "~/core/schema";
import { SeatBell } from "~/features/course-details/seat-bell";
import { SeatsFreshness } from "~/features/course-details/seats-freshness";
import { useCatalogFailure } from "~/features/schedule/catalog-error";
import { Walks } from "~/features/travel/walks";
import { useCampus } from "~/state/data-hooks";
import { useCurrentPlan, usePlanProblemsState } from "~/state/hooks";
import { EmptyState } from "~/ui/empty-state";
import { RADIUS } from "~/ui/radius";
import { Skeleton } from "~/ui/skeleton";
import { applyFix, openProblem } from "./actions";
import { LinkedMessage } from "./linked-message";

// The Problems tab (SPEC §3.6): everything in the plan that needs a look,
// most serious first, in the list Plan's Problems view shares
// (~/components/problem-list). Calm on purpose: no banners, no red boxes.
// Someone weighing two overlapping courses should be able to read this
// without feeling scolded (DESIGN §5). Under them, Walks: the trips between
// classes, the same check read the same way (docs/PRODUCT-MODEL.md §2.1).

/** Problems that quote a seat count. */
const SEAT_KINDS: ReadonlySet<Problem["kind"]> = new Set([
  "full",
  "few-seats",
  "watching",
]);

export function ProblemsPanel() {
  const current = useCurrentPlan();
  const { problems, checking: checkingPlan } = usePlanProblemsState();
  const hasPlaced = current?.plan.courses.some((c) => c.sectionCode !== null);
  // Tight walks wait for the campus's routes: until they're in too, one more
  // problem would land above Walks and push them down (docs/RULES.md §1).
  const campus = useCampus(false).state;
  const checking =
    checkingPlan ||
    (hasPlaced === true && (campus === "idle" || campus === "loading"));
  // One switch often fixes several: it's one button, on the first of them.
  const offeredAbove = fixesOfferedAbove(problems);
  // Nothing to check the plan against until the term's courses load.
  const failed = useCatalogFailure() !== null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelHeader
        title="Problems"
        facts={
          problems.length > 0
            ? problemCountFacts(countBySeverity(problems))
            : undefined
        }
      />
      <PanelBody className="pt-2 pb-6">
        {failed && (checking || !current) ? (
          <PanelNote>
            Problems show here once this term's courses load.
          </PanelNote>
        ) : (checking || !current) && hasPlaced !== false ? (
          <Checking />
        ) : !hasPlaced && problems.length === 0 ? (
          <EmptyState
            headingLevel={3}
            className="px-4 py-8"
            title="Nothing to check yet"
            line="Problems show up here as you add courses."
          />
        ) : problems.length === 0 ? (
          <ProblemsClear>Nothing to fix. This schedule works.</ProblemsClear>
        ) : (
          <>
            <ProblemList
              problems={problems}
              row={(p) => (
                <Row
                  key={p.id}
                  problem={p}
                  termId={current?.termId ?? null}
                  readOnly={current?.readOnly ?? true}
                  fixedAbove={offeredAbove.has(p.id)}
                />
              )}
            />
            {/* "3 seats left" and "Full" say when Testudo counted them. */}
            {current && problems.some((p) => SEAT_KINDS.has(p.kind)) ? (
              <div className="flex px-4 pt-1">
                <SeatsFreshness termId={current.termId} />
              </div>
            ) : null}
          </>
        )}
        {checking || !hasPlaced ? null : <Walks />}
      </PanelBody>
    </div>
  );
}

function Row({
  problem,
  termId,
  readOnly,
  fixedAbove,
}: {
  problem: Problem;
  termId: TermId | null;
  readOnly: boolean;
  /** A problem above has this one's switch: say so, don't repeat it. */
  fixedAbove: boolean;
}) {
  const { fix } = problem;
  return (
    <ProblemRow
      severity={problem.severity}
      icon={PROBLEM_ICON[problem.kind]}
      testId={`problem-${problem.kind}`}
      title={<MessageText message={problem.title} />}
      onOpen={() => openProblem(problem)}
      detail={
        problem.detail.length > 0 ? (
          <LinkedMessage message={problem.detail} />
        ) : null
      }
      extra={
        fix?.kind === "switch" && fixedAbove && !readOnly ? (
          <p className="emph-secondary text-xs">
            Switching to{" "}
            <LinkedMessage
              message={[{ kind: "section", sectionKey: fix.sectionKey }]}
            />{" "}
            fixes this too.
          </p>
        ) : null
      }
      actions={
        fix && !fixedAbove && !readOnly ? (
          <FixButton problem={problem} fix={fix} termId={termId} />
        ) : null
      }
    />
  );
}

/**
 * A problem's one-click fix. A full section's is the seat watch itself:
 * "Watch for a seat", then "Watching" with a filled bell, the same bell as
 * on its row in course details.
 */
function FixButton({
  problem,
  fix,
  termId,
}: {
  problem: Problem;
  fix: ProblemFix;
  termId: TermId | null;
}) {
  if (fix.kind === "watch")
    return termId ? (
      <SeatBell termId={termId} sectionKey={fix.sectionKey} variant="button" />
    ) : null;
  return (
    <ProblemFixButton
      label={fix.label}
      change={
        fix.kind === "switch" ? <MessageText message={fix.change} /> : undefined
      }
      onApply={() => applyFix(problem, fix)}
    />
  );
}

function Checking() {
  return (
    <div
      role="status"
      aria-label="Checking your schedule"
      className="flex flex-col"
    >
      {["w-3/4", "w-3/5"].map((w) => (
        <ListRow
          key={w}
          align="start"
          lead={<Skeleton className={cn("my-0.5 size-4", RADIUS.dot)} />}
        >
          <span className="flex h-5 items-center">
            <Skeleton className={cn("h-3", w)} />
          </span>
          <span className="mt-0.5 flex h-4 items-center">
            <Skeleton className="h-2.5 w-1/2" />
          </span>
        </ListRow>
      ))}
    </div>
  );
}
