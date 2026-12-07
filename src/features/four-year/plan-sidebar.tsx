import { cn } from "cn";
import type { ReactNode } from "react";
import { DrillBackBar } from "~/components/workbench/back-bar";
import {
  CREDITS_GOAL,
  CREDITS_GOAL_TOOLTIP,
  creditsHeadline,
} from "~/core/four-year/credits";
import { displayTitle } from "~/core/four-year/display-title";
import { WithTooltip } from "~/ui/tooltip";
import { CoursePanel } from "./course-panel";
import { CreditPanel } from "./credit-panel";
import { CLOSE_DRILL, useModel, usePlanNav } from "./model";
import { planView } from "./views";
import { PLAN_SIDEBAR_ID } from "./workbench-store";

// Plan's sidebar (V3 §2.13), on the workbench: the open view's panel (its
// route), starting with its panel header as the scheduler's tabs do, then a
// foot with the credits and the note on what Plan doesn't do. A course
// opened from a block or a search result is a drill-in over the view, with
// one Back, as in the scheduler.

/** "What Terpsicle doesn't do", always and quietly (V3 §2.1). */
export const UACHIEVE_URL = "https://uachieve.umd.edu/";

/** The desktop sidebar, which its resize handle controls. */
export const PLAN_SIDEBAR_FRAME_ID = "plan-sidebar";

/**
 * The plan's credits: a headline, a bar and what's earned, in progress and
 * planned. `page` heads a shared plan's page; `foot` sits quietly under the
 * sidebar's view, a step under its panel header (docs/DESIGN.md §7.8). From
 * 1024px the family bar says the headline ("104 of 120 credits"), so the
 * foot leaves it to the bar and keeps what only it has: the bar and the
 * breakdown. A tablet's bar has no room for it, so there the foot says it.
 */
export function CreditsSummary({ size = "page" }: { size?: "page" | "foot" }) {
  const { totals } = useModel();
  // Told apart by fill, not shade alone (docs/design/hybrid.md §3): earned
  // solid, in progress hatched, planned an outline at 3:1; the words under
  // the bar say each number.
  const segments = [
    { key: "earned", value: totals.earned, className: "bg-product-plan" },
    {
      key: "in progress",
      value: totals.inProgress,
      className:
        "bg-[repeating-linear-gradient(135deg,var(--product-plan)_0_3px,transparent_3px_6px)] ring-1 ring-product-plan ring-inset",
    },
    {
      key: "planned",
      value: totals.planned,
      className: "ring-1 ring-control-line ring-inset",
    },
  ];
  const scale = Math.max(CREDITS_GOAL, totals.total);
  return (
    // Gaps, not margins: a hidden headline leaves no space above the bar.
    <div className="flex flex-col gap-1.5">
      <WithTooltip label={CREDITS_GOAL_TOOLTIP}>
        {/* A tooltip on a heading: keyboard people reach it by its tabIndex. */}
        <p
          // biome-ignore lint/a11y/noNoninteractiveTabindex: the tooltip needs a focus stop
          tabIndex={0}
          className={cn(
            "tnum w-fit",
            size === "page"
              ? "font-semibold text-base"
              : // The bar's status shows it from 1024px (plan-bar.tsx).
                "emph-label text-xs lg:hidden",
          )}
        >
          {creditsHeadline(totals)}
        </p>
      </WithTooltip>
      {/* The foot leaves the bar to the plan summary's Credits, right
          beside it, so a page doesn't draw the same credits three times. */}
      <div
        aria-hidden="true"
        className={cn(
          "flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-hover",
          size === "foot" && "hidden",
        )}
      >
        {segments.map((s) =>
          s.value > 0 ? (
            <span
              key={s.key}
              className={s.className}
              style={{ width: `${(s.value / scale) * 100}%` }}
            />
          ) : null,
        )}
      </div>
      <p className="tnum text-muted text-xs">
        {totals.earned} earned · {totals.inProgress} in progress ·{" "}
        {totals.planned} planned
      </p>
    </div>
  );
}

/** "What Terpsicle doesn't do": under the sidebar, or the semesters on a phone. */
export function DegreeAuditNote({ className }: { className?: string }) {
  return (
    <p className={cn("text-muted text-xs", className)}>
      Terpsicle doesn't check your major's requirements.{" "}
      <WithTooltip label="UMD's degree audit, in a new tab">
        <a
          href={UACHIEVE_URL}
          target="_blank"
          rel="noreferrer"
          className="text-fg underline underline-offset-2"
        >
          Your degree audit does.
        </a>
      </WithTooltip>
    </p>
  );
}

/**
 * What the sidebar (or the phone drawer) holds. `view` is the open view's
 * route, which a course replaces while it's open. A phone's drawer has no
 * room to pin more than the panel: it shows the credits and the note on
 * the semesters instead (`compact`).
 */
export function PlanSidebarContent({
  view,
  compact = false,
}: {
  view: ReactNode;
  compact?: boolean;
}) {
  const nav = usePlanNav();
  const { doc } = useModel();
  const { course, credit } = nav.search;
  const creditEntry = credit
    ? doc.entries.find((e) => e.kind === "credit" && e.id === credit)
    : undefined;
  const back = { label: planView(nav.search.tab).label, mono: false };
  return (
    <div
      id={PLAN_SIDEBAR_ID}
      // The skip link lands here.
      tabIndex={-1}
      className="flex min-h-0 flex-1 flex-col outline-none"
    >
      {course ? (
        <section
          aria-label={`About ${course}`}
          className="flex min-h-0 flex-1 flex-col"
        >
          <DrillBackBar
            back={back}
            name={course}
            mono
            onBack={() => nav.back(CLOSE_DRILL)}
          />
          <div className="scroll-thin min-h-0 flex-1 overflow-y-auto overscroll-y-contain">
            <CoursePanel code={course} />
          </div>
        </section>
      ) : credit ? (
        <section
          aria-label={
            creditEntry?.kind === "credit"
              ? displayTitle(creditEntry.title)
              : "Credit"
          }
          className="flex min-h-0 flex-1 flex-col"
        >
          <DrillBackBar
            back={back}
            name={
              creditEntry?.kind === "credit"
                ? displayTitle(creditEntry.title)
                : "Credit"
            }
            onBack={() => nav.back(CLOSE_DRILL)}
          />
          <div className="scroll-thin min-h-0 flex-1 overflow-y-auto overscroll-y-contain">
            <CreditPanel entryId={credit} />
          </div>
        </section>
      ) : (
        view
      )}
      {compact ? null : (
        // Under the view, not over it: the view's panel header is the
        // sidebar's one header (QA5: "104 of 120 credits" over "GenEd").
        <div className="shrink-0 space-y-2 border-hairline border-t px-4 py-2">
          <CreditsSummary size="foot" />
          <DegreeAuditNote />
        </div>
      )}
    </div>
  );
}
