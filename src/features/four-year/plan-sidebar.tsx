import { cn } from "cn";
import type { ReactNode } from "react";
import { DrillBackBar } from "~/components/workbench/back-bar";
import { displayTitle } from "~/core/four-year/display-title";
import { WithTooltip } from "~/ui/tooltip";
import { CreditPanel } from "./credit-panel";
import { CLOSE_DRILL, useModel, usePlanNav } from "./model";
import { planView } from "./views";
import { PLAN_SIDEBAR_ID } from "./workbench-store";

// Plan's sidebar (V3 §2.13), on the workbench: the open view's panel (its
// route), starting with its panel header as the scheduler's tabs do, then a
// foot with the credits by kind and the note on what Plan doesn't do. A course
// opened from a block or a search result is a drill-in over the view, with
// one Back, as in the scheduler (its route: ./course-drill.tsx).

/** "What Terpsicle doesn't do", always and quietly (V3 §2.1). */
export const UACHIEVE_URL = "https://uachieve.umd.edu/";

/** The desktop sidebar, which its resize handle controls. */
export const PLAN_SIDEBAR_FRAME_ID = "plan-sidebar";

/**
 * The plan's credits by kind, quietly under the sidebar's view: earned, in
 * progress and planned. Their total ("104 of 120") is the summary line's,
 * over the semesters, and isn't said again here (docs/PRODUCT-MODEL.md
 * §4.2 rule 5).
 */
export function CreditsBreakdown() {
  const { totals } = useModel();
  return (
    <p data-figure="Credits by kind" className="tnum text-muted text-xs">
      {totals.earned} earned · {totals.inProgress} in progress ·{" "}
      {totals.planned} planned
    </p>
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
 * route, or a course's drill-in over it (its own route); a transfer credit
 * replaces it while it's open. A phone's drawer has no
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
  const { credit } = nav.search;
  const creditEntry = credit
    ? doc.entries.find((e) => e.kind === "credit" && e.id === credit)
    : undefined;
  const back = { label: planView(nav.search.tab).label, mono: false };
  return (
    <div
      id={PLAN_SIDEBAR_ID}
      // The skip link lands here.
      tabIndex={-1}
      // The gate's panel-anatomy check reads the panel under this.
      data-workbench-panel=""
      className="flex min-h-0 flex-1 flex-col outline-none"
    >
      {credit ? (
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
          <CreditsBreakdown />
          <DegreeAuditNote />
        </div>
      )}
    </div>
  );
}
