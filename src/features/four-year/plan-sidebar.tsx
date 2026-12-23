import { type ReactNode, useRef } from "react";
import { DrillBackBar } from "~/components/workbench/back-bar";
import { useDrillFocus } from "~/components/workbench/drill-focus";
import { displayTitle } from "~/core/four-year/display-title";
import { CreditPanel } from "./credit-panel";
import { RemoveFooter } from "./entry-controls";
import { CLOSE_DRILL, useModel, usePlanNav } from "./model";
import { planView } from "./views";
import { PLAN_SIDEBAR_ID } from "./workbench-store";

// Plan's sidebar (V3 §2.13), on the workbench: the open view's panel (its
// route), its panel header, one scroll area and any pinned footer, as the
// scheduler's tabs are. A course opened from a block or a search result is
// a drill-in over the view, with one Back, as in the scheduler (its route:
// ./course-drill.tsx).

/** The desktop sidebar, which its resize handle controls. */
export const PLAN_SIDEBAR_FRAME_ID = "plan-sidebar";

/**
 * What the sidebar (or the phone drawer) holds. `view` is the open view's
 * route, or a course's drill-in over it (its own route); a transfer credit
 * replaces it while it's open.
 */
export function PlanSidebarContent({ view }: { view: ReactNode }) {
  const nav = usePlanNav();
  const { doc } = useModel();
  const { credit, course } = nav.search;
  const sidebar = useRef<HTMLDivElement>(null);
  useDrillFocus(sidebar, [
    ...(credit ? [`credit:${credit}`] : course ? [`course:${course}`] : []),
  ]);
  const creditEntry = credit
    ? doc.entries.find((e) => e.kind === "credit" && e.id === credit)
    : undefined;
  const back = { label: planView(nav.search.tab).label, mono: false };
  return (
    <div
      ref={sidebar}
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
          data-layer=""
          data-active=""
          tabIndex={-1}
          className="flex min-h-0 flex-1 flex-col outline-none"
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
          <div
            // The drawer scrolls what a toast covers clear of it.
            data-panel-body=""
            className="scroll-thin min-h-0 flex-1 overflow-y-auto overscroll-y-contain"
          >
            <CreditPanel entryId={credit} />
          </div>
          <RemoveFooter
            entries={creditEntry ? [creditEntry] : []}
            onGone={() => nav.back(CLOSE_DRILL)}
          />
        </section>
      ) : (
        view
      )}
    </div>
  );
}
