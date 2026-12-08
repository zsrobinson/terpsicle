import { useEffect, useRef } from "react";
import {
  type DrawerPeek,
  WorkbenchDrawer,
} from "~/components/workbench/drawer";
import type { RailTab } from "~/core/schema";
import { useCreditsLabel, useCurrentPlan, useTermCatalog } from "~/state/hooks";
import { type DrawerSnap, useUi } from "~/state/ui-store";
import { ScheduleDrawerStrip } from "./drawer-strip";
import { currentView } from "./schedule-nav";
import { drillName } from "./schedule-view";
import { SIDEBAR_PANEL_ID, SidebarContent } from "./sidebar";
import { useSidebarStack } from "./sidebar-stack";
import { tabById } from "./tabs";

// Phones (SPEC §2; docs/PRODUCT-MODEL.md §2.3): the scheduler's sidebar in
// the workbench's bottom drawer. It rests at peek as you arrive, whatever
// the address, so the calendar is what you see and nothing moves as the
// plan's rows come in. Its header is the tool strip; a drill-in's Back row
// takes the strip's place. What moves it on its own is the scheduler's: a
// tool or a drill-in opened from elsewhere (a shortcut, the calendar)
// raises a resting drawer to half; reading a course on the calendar keeps
// the calendar in view; and a first visit shows its guide.

const getSnap = (): DrawerSnap => useUi.getState().drawerSnap;

export function MobileDrawer() {
  const snap = useUi((s) => s.drawerSnap);
  const setSnap = useUi((s) => s.setDrawerSnap);
  const { view, stack } = useSidebarStack();
  const tab = view.tab;
  const depth = stack.length;

  // Every arrival rests at peek, whatever the address and wherever the
  // drawer was when you left: the calendar is what you see, and nothing
  // moves as the plan loads. Once per mount (StrictMode's second run in
  // dev keeps the ref), before the first visit's guide below decides.
  const arrived = useRef(false);
  useEffect(() => {
    if (arrived.current) return;
    arrived.current = true;
    if (useUi.getState().drawerSnap !== "peek") setSnap("peek");
  }, [setSnap]);

  useCalendarStaysVisible(depth, stack.at(-1)?.kind);

  // A move to another tool, or deeper, that the drawer didn't make itself
  // (a shortcut, ⌘K, the calendar's blocks, a link) raises a resting
  // drawer to half, so what it opened shows. The strip's own taps happen
  // at half or full, and leave it there: a tool is a tab, not a push.
  // Arriving isn't a move: the first view is where `last` starts.
  const last = useRef<{ tab: RailTab; depth: number }>({ tab, depth });
  useEffect(() => {
    const tabChanged = last.current.tab !== tab;
    const deeper = depth > last.current.depth;
    last.current = { tab, depth };
    if ((tabChanged || deeper) && useUi.getState().drawerSnap === "peek")
      setSnap("half");
  }, [tab, depth, setSnap]);

  // A plan with nothing placed has nothing on its calendar, and the Courses
  // tab has the first-visit guide (and any bookmarks, as when Plan's "View
  // schedule" makes the plan): open far enough to show it, once, on arrival.
  // Half when it fits there (most phones), full on short screens. The one
  // arrival that doesn't rest at peek: peek would hide the only way in.
  // When the empty state moves onto the canvas (docs/PRODUCT-MODEL.md §3,
  // its PR 6), the drawer rests at peek here too and this goes.
  const empty =
    useCurrentPlan()?.plan.courses.every((c) => c.sectionCode === null) ===
    true;
  const greeted = useRef(false);
  // Raised to half and not yet measured: survives a remount (StrictMode's,
  // in dev) that cancels the measurement's frame.
  const rising = useRef(false);
  useEffect(() => {
    if (!empty) {
      // Something placed before the guide came: nothing left to show.
      rising.current = false;
      return;
    }
    if (!greeted.current) {
      greeted.current = true;
      const here = currentView();
      if (
        here.tab !== "courses" ||
        here.drill ||
        useUi.getState().drawerSnap !== "peek"
      )
        return;
      setSnap("half");
      rising.current = true;
    }
    if (!rising.current) return;
    // Measure once the half-height panel has laid out. On a cold page the
    // plan can be ready before the Courses panel has drawn its guide, so
    // wait for it, unless the student has moved on (another tab, or the
    // drawer moved) before it came.
    let frame = 0;
    const measure = () => {
      if (
        currentView().tab !== "courses" ||
        useUi.getState().drawerSnap !== "half"
      ) {
        rising.current = false;
        return;
      }
      const body = document.querySelector(
        `#${SIDEBAR_PANEL_ID} > [data-layer][data-active] [data-panel-body]`,
      );
      if (!body) {
        frame = requestAnimationFrame(measure);
        return;
      }
      rising.current = false;
      // Every way in (the guide's buttons) on screen; padding may overflow.
      // Both move with the drawer's slide, so compare them to each other.
      const bottom = body.getBoundingClientRect().bottom;
      const cut = [...body.querySelectorAll("button")].some(
        (b) => b.getBoundingClientRect().bottom > bottom + 1,
      );
      if (cut) setSnap("full");
    };
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(measure);
    });
    return () => cancelAnimationFrame(frame);
  }, [empty, setSnap]);

  return (
    <WorkbenchDrawer
      snap={snap}
      getSnap={getSnap}
      onSnap={setSnap}
      title="Sidebar"
      peek={useSchedulePeek()}
      // A drill-in's Back and name are its header: one row, not two.
      header={depth > 0 ? null : <ScheduleDrawerStrip />}
    >
      <SidebarContent />
    </WorkbenchDrawer>
  );
}

/**
 * What the resting drawer says: the tool and its one line, or the object a
 * drill-in is about. Courses counts the plan ("4 courses, 14 credits") once
 * the catalog can add its credits; other tools give their name alone, since
 * their figures (the problem count) have a home in the bar.
 */
function useSchedulePeek(): DrawerPeek {
  const { view, stack } = useSidebarStack();
  const current = useCurrentPlan();
  const catalog = useTermCatalog(current?.termId ?? null);
  const credits = useCreditsLabel();
  const top = stack.at(-1);
  if (top) return { name: drillName(top) };
  const name = tabById(view.tab).label;
  if (view.tab !== "courses" || !current) return { name };
  const placed = current.plan.courses.filter(
    (c) => c.sectionCode !== null,
  ).length;
  if (current.plan.courses.length === 0)
    return { name, status: "No courses yet" };
  const count = `${placed} ${placed === 1 ? "course" : "courses"}`;
  return {
    name,
    status: catalog && credits ? `${count}, ${credits}` : count,
  };
}

/**
 * Course details and a generated plan are read on the calendar: every
 * section as a ghost, or the plan previewed (docs/UX-REVIEW.md §3.6). Opening
 * one while the drawer is full lowers it to half, so the calendar shows.
 */
const READ_ON_THE_CALENDAR = new Set(["course", "generated-plan"]);

function useCalendarStaysVisible(depth: number, top: string | undefined) {
  const last = useRef(depth);
  useEffect(() => {
    const deeper = depth > last.current;
    last.current = depth;
    const ui = useUi.getState();
    if (deeper && top && READ_ON_THE_CALENDAR.has(top))
      if (ui.drawerSnap === "full") ui.setDrawerSnap("half");
  }, [depth, top]);
}
