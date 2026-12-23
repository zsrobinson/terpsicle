import type { ReactNode } from "react";
import {
  type DrawerPeek,
  WorkbenchDrawer,
} from "~/components/workbench/drawer";
import { ToolStrip, ToolStripItem } from "~/components/workbench/tool-strip";
import { displayTitle } from "~/core/four-year/display-title";
import type { PlanTab } from "~/core/schema";
import { isDrilled, useModel, usePlanNav } from "./model";
import { PlanSidebarContent } from "./plan-sidebar";
import { useCreditsLine } from "./summary";
import { chooseView } from "./view-nav";
import { PLAN_VIEWS, planView } from "./views";
import {
  PLAN_SIDEBAR_ID,
  planDrawerSnap,
  usePlanWorkbench,
} from "./workbench-store";

// Plan on a phone: its sidebar in the workbench's bottom drawer, as the
// scheduler's (docs/PRODUCT-MODEL.md §2.3). It rests at peek, naming the
// view and the plan's credits, which nothing over it says. Its header is the
// tool strip, every view a tool, the one you're on a named pill; a course
// or a credit opened over a view puts its own Back row in the strip's
// place. Loaded on phones only.

export function PlanDrawer({
  view,
  onPreload,
}: {
  view: ReactNode;
  /** Loads a view's route: a touch comes well before the tap's click. */
  onPreload: (tab: PlanTab) => void;
}) {
  const snap = usePlanWorkbench((s) => s.drawerSnap);
  const setSnap = usePlanWorkbench((s) => s.setDrawerSnap);
  const nav = usePlanNav();
  // What raises it on its own (a view or a course opened from elsewhere) is
  // the page's, which is there before this chunk (plan-page.tsx).
  return (
    <WorkbenchDrawer
      snap={snap}
      getSnap={planDrawerSnap}
      onSnap={setSnap}
      title="Sidebar"
      peek={usePlanPeek()}
      // A drill-in's Back and name are its header: one row, not two.
      header={
        isDrilled(nav.search) ? null : <PlanToolStrip onPreload={onPreload} />
      }
    >
      <PlanSidebarContent view={view} />
    </WorkbenchDrawer>
  );
}

/** The view's name and the plan's credits, or what's open over it. */
function usePlanPeek(): DrawerPeek {
  const { search } = usePlanNav();
  const { doc } = useModel();
  const credits = useCreditsLine();
  if (search.course) return { name: search.course };
  if (search.credit) {
    const entry = doc.entries.find(
      (e) => e.kind === "credit" && e.id === search.credit,
    );
    return {
      name: entry?.kind === "credit" ? displayTitle(entry.title) : "Credit",
    };
  }
  return { name: planView(search.tab).label, status: credits };
}

function PlanToolStrip({ onPreload }: { onPreload: (tab: PlanTab) => void }) {
  const nav = usePlanNav();
  const { tab } = nav.search;
  return (
    <ToolStrip label="Plan views">
      {PLAN_VIEWS.map((v) => (
        <ToolStripItem
          key={v.tab}
          icon={v.icon}
          label={v.label}
          shortcut={v.shortcut}
          current={v.tab === tab}
          controls={PLAN_SIDEBAR_ID}
          onClick={() => chooseView(nav, v.tab)}
          onPreload={() => onPreload(v.tab)}
        />
      ))}
    </ToolStrip>
  );
}
