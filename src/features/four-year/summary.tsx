import { cn } from "cn";
import type { ReactNode } from "react";
import { COURSE_COLOR_LABELS } from "~/core/color";
import { CREDITS_GOAL, CREDITS_GOAL_TOOLTIP } from "~/core/four-year/credits";
import { genEdTally, genEdTallyLine } from "~/core/four-year/gen-ed";
import { formatPlanGpa } from "~/core/four-year/gpa";
import type { CourseColor, DeptCode } from "~/core/schema";
import { ActionMenu } from "~/ui/action-menu";
import { Button } from "~/ui/button";
import { Digits } from "~/ui/digits";
import { RADIUS } from "~/ui/radius";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import {
  DepartmentColorItems,
  dotStyle,
  useDepartmentColors,
} from "./department-colors";
import { useModel, usePlanReadOnly } from "./model";

// The summary line at the top of the grid (docs/PRODUCT-MODEL.md §3): the
// one home of the plan's GPA, its credits toward 120 and its GenEds. They
// appear nowhere else on the page (rule 5; the gate's `repeat` check reads
// `data-figure`), and the GenEds are counted by `genEdTally`, as the GenEd
// panel counts them. Each figure is a label, a number with its unit beside
// it, and a third line (a bar, or the projected GPA) at the same height in
// all three, in tabular figures in a width of its own, so nothing moves as
// the numbers change. The departments' dots sit at the right, as a legend.
// A phone fits the three in one row; a shared plan has no grades, so no GPA.

/** Label over figure over a third line, in a width the figure can't outgrow. */
function Figure({
  label,
  figure,
  value,
  extra,
  className,
}: {
  label: string;
  /** The gate's name for it (`data-figure`): one per screen. */
  figure: string;
  value: ReactNode;
  extra?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", className)}>
      <dt className="text-muted text-xs">{label}</dt>
      <dd
        data-figure={figure}
        className="tnum flex min-w-0 items-baseline gap-1 whitespace-nowrap"
      >
        {value}
      </dd>
      {/* The bar's line, even where there's nothing on it. */}
      <dd className="flex h-4 min-w-0 items-center">{extra}</dd>
    </div>
  );
}

/**
 * The figure's number, and its muted unit ("of 120"). A null number is
 * still being counted: a bar in its place, never a figure that's wrong.
 */
function FigureNumber({
  n,
  unit,
  testId,
  width,
  privateValue = false,
}: {
  n: string | null;
  unit?: string;
  testId: string;
  /** Room for its widest value, in characters, so the unit never moves. */
  width: string;
  privateValue?: boolean;
}) {
  return (
    <span
      data-testid={testId}
      data-private={privateValue ? "" : undefined}
      className="flex items-baseline gap-1"
    >
      <span className={cn("font-semibold text-xl leading-none", width)}>
        {/* A recomputed figure rolls its changed digits (§5, row 3). */}
        {n === null ? (
          // A digit's line under it, so the row's baseline is the one its
          // number gives: a box alone put it at the box's foot, and the
          // line grew 3px while a figure was counted (review round 15).
          <span className="relative block">
            <span aria-hidden="true" className="invisible">
              0
            </span>
            <Skeleton
              data-figure-loading=""
              className={cn("absolute inset-x-0 top-0 h-5 w-full", RADIUS.mark)}
            />
          </span>
        ) : (
          <Digits text={n} />
        )}
      </span>
      {unit ? <span className="text-muted text-xs"> {unit}</span> : null}
    </span>
  );
}

/**
 * A bar of `of` parts in ink: done filled, the rest of what's planned an
 * outline, the remainder the track. Told apart by fill, not shade alone.
 */
function Meter({
  done,
  planned,
  of,
}: {
  done: number;
  planned: number;
  of: number;
}) {
  const scale = Math.max(of, planned);
  const rest = Math.max(0, planned - done);
  return (
    <span
      aria-hidden="true"
      className={cn(
        "forced-track flex h-1 w-full max-w-24 gap-px overflow-hidden bg-hover",
        RADIUS.mark,
      )}
    >
      {done > 0 ? (
        <span
          className="forced-fill bg-fg"
          style={{ width: `${(done / scale) * 100}%` }}
        />
      ) : null}
      {rest > 0 ? (
        <span
          className="ring-1 ring-fg/50 ring-inset"
          style={{ width: `${(rest / scale) * 100}%` }}
        />
      ) : null}
    </span>
  );
}

/** A figure with a tooltip of its own: a focus stop, so the keyboard reaches it. */
function Explained({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <WithTooltip label={label}>
      <span
        // biome-ignore lint/a11y/noNoninteractiveTabindex: the tooltip needs a focus stop
        tabIndex={0}
        className={RADIUS.mark}
      >
        {children}
      </span>
    </WithTooltip>
  );
}

function LegendItem({ dept, color }: { dept: DeptCode; color: CourseColor }) {
  const readOnly = usePlanReadOnly();
  const dot = (
    <span
      aria-hidden="true"
      data-dept-color={color}
      className={cn("block size-2 shrink-0", RADIUS.dot)}
      style={dotStyle(color)}
    />
  );
  if (readOnly)
    return (
      <li className="flex items-center gap-1.5 px-1 text-muted text-xs">
        {dot}
        <span className="ident">{dept}</span>
      </li>
    );
  return (
    <li>
      <ActionMenu
        title={`Color for ${dept}`}
        tooltip={`Change ${dept}'s color`}
        align="end"
        className="w-[200px]"
        trigger={
          <Button
            variant="ghost"
            size="sm"
            // The color's name too: the dot alone would be its only sign.
            aria-label={`${dept} color: ${COURSE_COLOR_LABELS[color]}`}
            className="h-7 gap-1.5 px-1.5 font-normal text-muted text-xs hover:text-fg"
          >
            {dot}
            <span className="ident">{dept}</span>
          </Button>
        }
      >
        <DepartmentColorItems dept={dept} />
      </ActionMenu>
    </li>
  );
}

/** Which color each department wears, and (in your own plan) the way to change it. */
function Legend() {
  const { colors } = useDepartmentColors();
  if (colors.size === 0) return null;
  return (
    <ul
      aria-label="Department colors"
      className="-mx-1.5 flex flex-wrap items-center gap-0.5 md:mx-0 md:ml-auto md:max-w-[50%] md:justify-end"
    >
      {[...colors].map(([dept, color]) => (
        <LegendItem key={dept} dept={dept} color={color} />
      ))}
    </ul>
  );
}

export function PlanSummary() {
  const { gpa, projectedGpa, totals, genEds, deptsLoading } = useModel();
  const readOnly = usePlanReadOnly();
  const tally = genEdTally(genEds.progress);
  // Until the plan's departments are in, a course counts no credits and no
  // GenEds ("67 of 120", then "104"): each figure waits as a bar instead.
  const known = !deptsLoading;
  const meterSkeleton = (
    <Skeleton className={cn("h-1 w-full max-w-24", RADIUS.mark)} />
  );
  return (
    <section
      aria-label="Plan summary"
      // One row from lg only: from md the board sits beside the 320px
      // sidebar, and at 768 its 386px cut "11 of 11 planned" (review round
      // 14, the tablet's capped sidebar).
      className="flex flex-col gap-3 px-1 lg:flex-row lg:items-end lg:gap-x-8"
    >
      <dl
        className={cn(
          "grid gap-x-3 lg:flex lg:gap-x-8",
          readOnly ? "grid-cols-2" : "grid-cols-3",
        )}
      >
        {readOnly ? null : (
          <Figure
            label="GPA"
            figure="GPA"
            className="lg:w-24"
            value={
              <FigureNumber
                n={known ? formatPlanGpa(gpa.gpa) : null}
                testId="plan-gpa"
                width="min-w-[4ch]"
                privateValue
              />
            }
            extra={
              known && projectedGpa ? (
                <span className="tnum truncate text-muted text-xs">
                  projected{" "}
                  <span data-private="">{formatPlanGpa(projectedGpa.gpa)}</span>
                </span>
              ) : null
            }
          />
        )}
        <Figure
          // Everything in the plan, done or not: beside the sidebar's
          // "Earned 0 cr", a bare "Credits 104 of 120" read as earned
          // (review round 17).
          label="Credits in plan"
          figure="Credits"
          className="lg:w-28"
          value={
            <Explained label={CREDITS_GOAL_TOOLTIP}>
              <FigureNumber
                n={known ? String(totals.total) : null}
                unit={`of ${CREDITS_GOAL}`}
                testId="plan-credits"
                width="min-w-[3ch]"
              />
            </Explained>
          }
          extra={
            known ? (
              <Meter
                done={totals.earned}
                planned={totals.total}
                of={CREDITS_GOAL}
              />
            ) : (
              meterSkeleton
            )
          }
        />
        <Figure
          label="GenEds"
          figure="GenEds"
          className="lg:w-32"
          value={
            <Explained
              label={
                known
                  ? `${genEdTallyLine(tally)}. Counted from the GenEd codes Testudo gives each course.`
                  : "Counted from the GenEd codes Testudo gives each course."
              }
            >
              <FigureNumber
                n={known ? String(tally.planned) : null}
                unit={`of ${tally.of} planned`}
                testId="plan-gened"
                width="min-w-[2ch]"
              />
            </Explained>
          }
          extra={
            known ? (
              <Meter done={tally.done} planned={tally.planned} of={tally.of} />
            ) : (
              meterSkeleton
            )
          }
        />
      </dl>
      <Legend />
    </section>
  );
}
