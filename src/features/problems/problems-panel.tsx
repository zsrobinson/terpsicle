import { cn } from "cn";
import { MessageText } from "~/components/message-text";
import { PanelBody, PanelHeader, PanelNote } from "~/components/panel";
import {
  ProblemAction,
  ProblemList,
  ProblemRow,
  ProblemsClear,
} from "~/components/problem-list";
import type { CatalogIndex } from "~/core/catalog";
import { countBySeverity, problemCountWords } from "~/core/problems";
import {
  type Problem,
  type ProblemFix,
  parseSectionKey,
  type Subject,
  type TermId,
} from "~/core/schema";
import { SeatBell } from "~/features/course-details/seat-bell";
import { SeatsFreshnessRow } from "~/features/course-details/seats-freshness";
import { sectionMeetingWords } from "~/features/course-details/words";
import { useCatalogFailure } from "~/features/schedule/catalog-error";
import { planLabel } from "~/features/schedule/plan-label";
import { Walks } from "~/features/travel/walks";
import { useCampus } from "~/state/data-hooks";
import {
  useCurrentPlan,
  usePlanProblemsState,
  useTermCatalog,
} from "~/state/hooks";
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
  // problem would land above Walks and push them down (docs/RULES.md, L2).
  const campus = useCampus(false).state;
  const checking =
    checkingPlan ||
    (hasPlaced === true && (campus === "idle" || campus === "loading"));
  // Nothing to check the plan against until the term's courses load.
  const failed = useCatalogFailure() !== null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelHeader
        title="Problems"
        sub={
          // The top bar's words exactly: "2 problems · 1 note".
          problems.length > 0
            ? problemCountWords(countBySeverity(problems))
            : current
              ? planLabel(current)
              : undefined
        }
      />
      <PanelBody>
        {failed && (checking || !current) ? (
          <PanelNote>
            Problems show here once this term's courses load.
          </PanelNote>
        ) : (checking || !current) && hasPlaced !== false ? (
          <Checking />
        ) : problems.length === 0 ? (
          <ProblemsClear>
            {hasPlaced
              ? "Nothing to fix. This schedule works."
              : "Nothing to check yet. Problems show up here as you add courses."}
          </ProblemsClear>
        ) : (
          <>
            {/* "3 seats left" and "Full" say when Testudo counted them. */}
            {current && problems.some((p) => SEAT_KINDS.has(p.kind)) ? (
              <SeatsFreshnessRow termId={current.termId} />
            ) : null}
            <ProblemList
              problems={problems}
              row={(p) => (
                <Row
                  key={p.id}
                  problem={p}
                  termId={current?.termId ?? null}
                  readOnly={current?.readOnly ?? true}
                />
              )}
            />
          </>
        )}
        {checking || !current ? null : <Walks />}
      </PanelBody>
    </div>
  );
}

function openLabel(subject: Subject | undefined): string {
  switch (subject?.kind) {
    case "course":
      return `Open ${subject.courseCode}`;
    case "section":
      return `Open ${parseSectionKey(subject.sectionKey)?.courseCode ?? "the course"}`;
    case "connection":
      return "Open this connection";
    case "block":
      return "Open this block";
    default:
      return "Open";
  }
}

function Row({
  problem,
  termId,
  readOnly,
}: {
  problem: Problem;
  termId: TermId | null;
  readOnly: boolean;
}) {
  const { fix } = problem;
  return (
    <ProblemRow
      severity={problem.severity}
      testId={`problem-${problem.kind}`}
      title={<MessageText message={problem.title} />}
      openLabel={openLabel(problem.subjects[0])}
      onOpen={() => openProblem(problem)}
      detail={
        problem.detail.length > 0 ? (
          <LinkedMessage message={problem.detail} />
        ) : null
      }
      actions={
        fix && !readOnly ? (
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
  const index = useTermCatalog(termId)?.index;
  if (fix.kind === "watch")
    return termId ? (
      <SeatBell termId={termId} sectionKey={fix.sectionKey} variant="button" />
    ) : null;
  return (
    <ProblemAction
      // When it meets, so "Switch ENGL393 to FC01" says what FC01 is.
      tooltip={`${fix.label}${switchWhen(index, fix)}. You can undo this.`}
      onClick={() => applyFix(problem, fix)}
    >
      {fix.label}
    </ProblemAction>
  );
}

/** ": MWF 10–10:50am · KEY 0125" for a switch's section, or "". */
function switchWhen(index: CatalogIndex | undefined, fix: ProblemFix): string {
  if (fix.kind !== "switch") return "";
  const section = index?.sections.get(fix.sectionKey)?.section;
  return section ? `: ${sectionMeetingWords(section)}` : "";
}

function Checking() {
  return (
    <div
      role="status"
      aria-label="Checking your schedule"
      className="flex flex-col"
    >
      {[0.7, 0.55].map((w) => (
        <div key={w} className="flex gap-3 px-4 py-3">
          <Skeleton className={cn("size-4", RADIUS.dot)} />
          <div className="flex flex-1 flex-col gap-1.5">
            <Skeleton className="h-3" style={{ width: `${w * 100}%` }} />
            <Skeleton className="h-2.5 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
}
