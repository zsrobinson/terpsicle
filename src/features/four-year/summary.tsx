import { cn } from "cn";
import type { ReactNode } from "react";
import { CREDITS_GOAL, CREDITS_GOAL_TOOLTIP } from "~/core/four-year/credits";
import { genEdTally, genEdTallyLine } from "~/core/four-year/gen-ed";
import { formatPlanGpa } from "~/core/four-year/gpa";
import { Digits } from "~/ui/digits";
import { RADIUS } from "~/ui/radius";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import { CoursesMissing } from "./courses-missing";
import { useModel, usePlanReadOnly } from "./model";

// The plan's totals in one line, the one home of its credits toward 120,
// its GenEds and its GPA: they appear nowhere else on the page (the gate's
// `repeat` check reads `data-figure`), and the GenEds are counted by
// `genEdTally`, as Progress counts them. One meter, for the credits.

/** A figure with more to say: a focus stop, so the keyboard reaches its tooltip. */
function Figure({
  label,
  figure,
  className,
  children,
}: {
  label: ReactNode;
  /** The gate's name for it: one per screen. */
  figure: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <WithTooltip label={label} side="bottom">
      <span
        // biome-ignore lint/a11y/noNoninteractiveTabindex: the tooltip needs a focus stop
        tabIndex={0}
        data-figure={figure}
        className={cn(
          "tnum shrink-0 whitespace-nowrap",
          RADIUS.mark,
          className,
        )}
      >
        {children}
      </span>
    </WithTooltip>
  );
}

/** A number still being counted: a bar as wide as its usual value, never a wrong one. */
function Counted({ n, width }: { n: string | null; width: string }) {
  return n === null ? (
    <Skeleton
      data-figure-loading=""
      className={cn("inline-block h-3 align-middle", width)}
    />
  ) : (
    <Digits text={n} />
  );
}

/** Earned in ink, the rest of what's planned a step lighter, on the track. */
function Meter({
  earned,
  total,
  className,
}: {
  earned: number;
  total: number;
  className?: string;
}) {
  const scale = Math.max(CREDITS_GOAL, total);
  return (
    <span
      aria-hidden="true"
      className={cn(
        "forced-track flex h-1 overflow-hidden bg-hover",
        RADIUS.mark,
        className,
      )}
    >
      <span
        className="forced-fill bg-fg transition-[width] duration-(--dur-slow) ease-out"
        style={{ width: `${(earned / scale) * 100}%` }}
      />
      <span
        className="bg-fg/40 transition-[width] duration-(--dur-slow) ease-out"
        style={{ width: `${((total - earned) / scale) * 100}%` }}
      />
    </span>
  );
}

const DOT = (
  <span aria-hidden="true" className="px-1.5 max-md:px-1">
    ·
  </span>
);

export function PlanSummary({ className }: { className?: string }) {
  const { gpa, totals, genEds, deptsLoading, coursesMissing } = useModel();
  const readOnly = usePlanReadOnly();
  const tally = genEdTally(genEds.progress);
  // Until the plan's departments are in, a course counts no credits and no
  // GenEds: each number waits as a bar instead.
  const known = !deptsLoading;
  if (coursesMissing)
    return (
      <section
        aria-label="Plan summary"
        className={cn("flex items-center text-sm", className)}
      >
        <CoursesMissing
          message="Some of your courses didn't load, so we can't total your credits."
          className="w-full flex-row items-center justify-between gap-3 py-0"
        />
      </section>
    );
  return (
    <section
      aria-label="Plan summary"
      className={cn(
        "flex items-center text-muted text-sm max-md:flex-col max-md:items-stretch max-md:justify-center max-md:gap-1.5",
        className,
      )}
    >
      {/* One line on a desktop, the meter between its credits and the rest;
          a phone's meter is as wide as the page, under them. A div, as a
          loading figure's skeleton can't sit in a paragraph. */}
      <div className="flex min-w-0 items-baseline md:contents">
        <Figure
          label={
            <>
              {known ? (
                <>
                  {totals.earned} earned, {totals.total - totals.earned} to go
                  in this plan.
                  <br />
                </>
              ) : null}
              {CREDITS_GOAL_TOOLTIP}
            </>
          }
          figure="Credits"
          className="font-medium text-fg"
        >
          <span data-testid="plan-credits">
            <Counted n={known ? String(totals.total) : null} width="w-6" />
            {/* The narrowest phones leave "of 120" to the meter, so a GPA
                still fits on the line. */}
            <span className="max-[359px]:sr-only">{` of ${CREDITS_GOAL}`}</span>
          </span>
          {" credits"}
        </Figure>
        <span className="flex shrink-0 items-baseline md:order-2">
          {/* Only between two facts: on a desktop the meter comes before
              this one, and the dot leaves its room. */}
          <span data-gen-eds-dot="" className="md:invisible">
            {DOT}
          </span>
          <Figure
            label={
              known
                ? genEdTallyLine(tally)
                : "Counted from the GenEd codes Testudo gives each course."
            }
            figure="GenEds"
          >
            <span data-testid="plan-gened">
              <Counted n={known ? String(tally.planned) : null} width="w-4" />
              {/* A phone has no room for "of 11" beside a GPA. "planned"
                  stays at every width: without it the line reads as done. */}
              <span className="max-md:sr-only">{` of ${tally.of}`}</span>
            </span>
            {" GenEds planned"}
          </Figure>
          {readOnly || !known || gpa.gpa === null ? null : (
            <>
              {DOT}
              <span data-figure="GPA" className="tnum shrink-0">
                <span data-private="" data-testid="plan-gpa">
                  <Digits text={formatPlanGpa(gpa.gpa)} />
                </span>
                {" GPA"}
              </span>
            </>
          )}
        </span>
      </div>
      <Meter
        earned={known ? totals.earned : 0}
        total={known ? totals.total : 0}
        className="md:order-1 md:mr-1.5 md:ml-3 md:w-28"
      />
    </section>
  );
}
