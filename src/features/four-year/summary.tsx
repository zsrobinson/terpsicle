import { cn } from "cn";
import type { ReactNode } from "react";
import { COURSE_COLOR_LABELS } from "~/core/color";
import { CREDITS_GOAL, CREDITS_GOAL_TOOLTIP } from "~/core/four-year/credits";
import { formatPlanGpa } from "~/core/four-year/gpa";
import { genEdsCovered } from "~/core/home";
import type { CourseColor, DeptCode } from "~/core/schema";
import { dotStyle } from "~/features/calendar/tint";
import { ActionMenu } from "~/ui/action-menu";
import { Button } from "~/ui/button";
import { WithTooltip } from "~/ui/tooltip";
import { DepartmentColorItems, useDepartmentColors } from "./department-colors";
import { useModel, usePlanReadOnly } from "./model";

// The line over the semesters (layout A, docs/decisions.md "Plan: years as
// rows"): the plan's GPA, its credits toward 120 and its GenEds, each a
// number with a small word over it, and the departments' colors at the
// end. A shared plan has no grades, so it shows no GPA at all.

function Stat({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-0.5", className)}>
      <dt className="text-muted text-xs">{label}</dt>
      <dd className="flex items-baseline gap-1.5">{children}</dd>
    </div>
  );
}

/** Earned in Plan's green, what's still to come as an outline: for the eye. */
function CreditsMeter() {
  const { totals } = useModel();
  const scale = Math.max(CREDITS_GOAL, totals.total);
  const rest = totals.inProgress + totals.planned;
  return (
    <span
      aria-hidden="true"
      className="forced-track mt-1 flex h-1 w-24 gap-px overflow-hidden rounded-full bg-hover"
    >
      {totals.earned > 0 ? (
        <span
          className="forced-fill bg-product-plan"
          style={{ width: `${(totals.earned / scale) * 100}%` }}
        />
      ) : null}
      {rest > 0 ? (
        <span
          className="ring-1 ring-product-plan ring-inset"
          style={{ width: `${(rest / scale) * 100}%` }}
        />
      ) : null}
    </span>
  );
}

function LegendItem({ dept, color }: { dept: DeptCode; color: CourseColor }) {
  const readOnly = usePlanReadOnly();
  const dot = (
    <span
      aria-hidden="true"
      data-dept-color={color}
      className="block size-2 shrink-0 rounded-full"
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
      className="flex flex-wrap items-center gap-0.5 md:ml-auto md:justify-end"
    >
      {[...colors].map(([dept, color]) => (
        <LegendItem key={dept} dept={dept} color={color} />
      ))}
    </ul>
  );
}

export function PlanSummary() {
  const { gpa, projectedGpa, totals, genEds } = useModel();
  const readOnly = usePlanReadOnly();
  const covered = genEdsCovered(genEds.progress);
  return (
    <section
      aria-label="Plan summary"
      className="flex flex-col gap-3 px-1 md:flex-row md:flex-wrap md:items-end md:gap-x-8"
    >
      <dl className="flex flex-wrap items-end gap-x-8 gap-y-3">
        {readOnly ? null : (
          <Stat label="GPA">
            <span
              data-private=""
              data-testid="plan-gpa"
              className="tnum font-semibold text-2xl leading-none"
            >
              {formatPlanGpa(gpa.gpa)}
            </span>
            {projectedGpa ? (
              <span className="tnum text-muted text-xs">
                projected{" "}
                <span data-private="">{formatPlanGpa(projectedGpa.gpa)}</span>
              </span>
            ) : null}
          </Stat>
        )}
        <Stat label="Credits" className="items-start">
          <WithTooltip label={CREDITS_GOAL_TOOLTIP}>
            {/* A focus stop, so the keyboard reaches the tooltip. */}
            <span
              // biome-ignore lint/a11y/noNoninteractiveTabindex: the tooltip needs a focus stop
              tabIndex={0}
              className="flex flex-col"
            >
              <span className="tnum flex items-baseline gap-1">
                <span className="font-semibold text-2xl leading-none">
                  {totals.total}
                </span>
                <span className="text-muted text-sm">of {CREDITS_GOAL}</span>
              </span>
              <CreditsMeter />
            </span>
          </WithTooltip>
        </Stat>
        <Stat label="GenEds">
          <span className="tnum font-semibold text-2xl leading-none">
            {covered.covered}
          </span>
          <span className="tnum text-muted text-sm">of {covered.of}</span>
        </Stat>
      </dl>
      <Legend />
    </section>
  );
}
