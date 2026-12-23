import { cn } from "cn";
import {
  CREDITS_GOAL,
  CREDITS_GOAL_TOOLTIP,
  creditSegments,
  creditsHeadline,
  PROGRESS_LABELS,
} from "~/core/four-year/credits";
import { formatPlanGpa } from "~/core/four-year/gpa";
import { Digits } from "~/ui/digits";
import { RADIUS } from "~/ui/radius";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import { CoursesMissing } from "./courses-missing";
import { useModel, usePlanReadOnly } from "./model";
import { CreditMeter, StatusDot } from "./status-mark";

// The plan's credits toward 120 and its GPA, at the head of Overview and of a
// shared plan: their one home on the page (the gate's `repeat` check reads
// `data-figure`). The words under the meter are its key, so a color never
// stands alone. The GPA is a result, not a plan, so it's quieter than the
// credits and isn't there until a grade is.

/** The GPA you have, in the corner. */
function Gpa() {
  const { gpa, deptsLoading } = useModel();
  const readOnly = usePlanReadOnly();
  // Until every course has its credits, a GPA would weigh them wrong.
  if (readOnly || deptsLoading || gpa.gpa === null) return null;
  return (
    <span data-figure="GPA" className="tnum shrink-0 text-muted text-sm">
      <span
        data-private=""
        data-testid="plan-gpa"
        className="font-medium text-fg"
      >
        <Digits text={formatPlanGpa(gpa.gpa)} />
      </span>
      {" GPA"}
    </span>
  );
}

/** With the what-if grades in semesters to come: only once there are some. */
function ProjectedGpa() {
  const { projectedGpa, deptsLoading } = useModel();
  const readOnly = usePlanReadOnly();
  if (readOnly || deptsLoading || !projectedGpa) return null;
  return (
    <WithTooltip label="With the grades you've set in semesters to come">
      <span
        // biome-ignore lint/a11y/noNoninteractiveTabindex: the tooltip needs a focus stop
        tabIndex={0}
        className={cn("tnum ml-auto shrink-0", RADIUS.mark)}
      >
        <span data-private="" data-testid="projected-gpa">
          {formatPlanGpa(projectedGpa.gpa)}
        </span>
        {" projected"}
      </span>
    </WithTooltip>
  );
}

export function PlanSummary({ className }: { className?: string }) {
  const { totals, deptsLoading, coursesMissing } = useModel();
  const readOnly = usePlanReadOnly();
  // Until the plan's departments are in, a course counts no credits: the
  // number waits as a bar, never a wrong one.
  const known = !deptsLoading;
  const segments = known ? creditSegments(totals) : [];
  return (
    <section aria-label="Plan summary" className={className}>
      {coursesMissing ? (
        <CoursesMissing
          message={
            readOnly
              ? "Some of the courses didn't load, so we can't total the credits."
              : "Some of your courses didn't load, so we can't total your credits or check the whole plan."
          }
          className="py-0"
        />
      ) : (
        <>
          {/* At large text on a small phone the GPA goes under the credits,
              which would otherwise break over lines beside it. */}
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <WithTooltip label={CREDITS_GOAL_TOOLTIP}>
              <span
                // biome-ignore lint/a11y/noNoninteractiveTabindex: the tooltip needs a focus stop
                tabIndex={0}
                data-figure="Credits"
                className={cn("emph-title tnum text-base", RADIUS.mark)}
              >
                <span data-testid="plan-credits">
                  {known ? (
                    <Digits text={String(totals.total)} />
                  ) : (
                    <Skeleton
                      data-figure-loading=""
                      className="inline-block h-3.5 w-6 align-middle"
                    />
                  )}
                  {` of ${CREDITS_GOAL}`}
                </span>
                {" credits"}
              </span>
            </WithTooltip>
            <Gpa />
          </div>
          <CreditMeter segments={segments} className="mt-2" />
          <div className="mt-2 flex min-h-4 flex-wrap gap-x-4 gap-y-1 text-muted text-xs">
            {known ? (
              segments.length > 0 ? (
                <ul
                  aria-label="Credits by kind"
                  className="flex flex-wrap gap-x-4 gap-y-1"
                >
                  {segments.map(({ status, credits }) => (
                    <li
                      key={status}
                      data-figure={`Credits ${status}`}
                      className="tnum flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <StatusDot status={status} />
                      {credits} {PROGRESS_LABELS[status].toLowerCase()}
                    </li>
                  ))}
                </ul>
              ) : null
            ) : (
              <Skeleton className="h-3 w-44" />
            )}
            <ProjectedGpa />
          </div>
        </>
      )}
    </section>
  );
}

/**
 * "86 of 120 credits" in words, where Overview isn't open to say it: a
 * phone's resting drawer, and Search as you add. Null while the courses are
 * on their way, undefined when some of them never came.
 */
export function useCreditsLine(): string | null | undefined {
  const { totals, deptsLoading, coursesMissing } = useModel();
  if (coursesMissing) return undefined;
  return deptsLoading ? null : creditsHeadline(totals);
}
