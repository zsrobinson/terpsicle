import { useEffect, useRef } from "react";
import { WorkbenchDrawer } from "~/components/workbench/drawer";
import type { RailTab } from "~/core/schema";
import { useCurrentPlan } from "~/state/hooks";
import { type DrawerSnap, useUi } from "~/state/ui-store";
import { ScheduleDrawerStrip } from "./drawer-strip";
import { currentView } from "./schedule-nav";
import { SIDEBAR_PANEL_ID, SidebarContent } from "./sidebar";
import { useSidebarStack } from "./sidebar-stack";

// Phones (SPEC §2; docs/design/hybrid.md §2): the scheduler's sidebar in
// the workbench's bottom drawer, which is the courses sheet: resting, its
// strip and the plan's header are the tray; raised, the Courses panel.
// What moves it on its own is the scheduler's: a tool (Search, Problems, …)
// is a pushed page, at full with the tab bar stepped aside; Courses rests
// at half; a drill-in raises a resting drawer; reading a course on the
// calendar keeps the calendar in view; and a first visit shows its guide.

const getSnap = (): DrawerSnap => useUi.getState().drawerSnap;

export function MobileDrawer() {
  const snap = useUi((s) => s.drawerSnap);
  const setSnap = useUi((s) => s.setDrawerSnap);
  const { view, stack } = useSidebarStack();
  const tab = view.tab;
  const depth = stack.length;
  useCalendarStaysVisible(depth, stack.at(-1)?.kind);

  // A tool, however it opens (the Tools menu, a shortcut, a link to Search
  // with its text, or to Problems), is a pushed page: full, the tab bar
  // stepped aside. Back on Courses, a full drawer comes down to half, so
  // the calendar shows again. Drilling in from elsewhere (the calendar)
  // raises a resting drawer so the result is visible; so does arriving on
  // a drill-in (a seat-alert email's link), which the URL names from the
  // first render.
  const last = useRef<{ tab: RailTab; depth: number }>({
    tab: "courses",
    depth: 0,
  });
  useEffect(() => {
    const tabChanged = last.current.tab !== tab;
    const deeper = depth > last.current.depth;
    const shallower = depth < last.current.depth;
    last.current = { tab, depth };
    const now = useUi.getState().drawerSnap;
    if (tabChanged && depth === 0) {
      if (tab !== "courses") setSnap("full");
      else if (now === "full") setSnap("half");
      return;
    }
    // Back from a course read over a tool's page (Search's result): the
    // tool's page again.
    if (shallower && depth === 0 && tab !== "courses" && now === "half") {
      setSnap("full");
      return;
    }
    if ((tabChanged || deeper) && now === "peek") setSnap("half");
  }, [tab, depth, setSnap]);

  // A plan with nothing placed has nothing on its calendar, and the Courses
  // tab has the first-visit guide (and any bookmarks, as when Plan's "View
  // schedule" makes the plan): open far enough to show it, once, on arrival.
  // Half when it fits there (most phones), full on short screens.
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
      tabs={<ScheduleDrawerStrip />}
    >
      <SidebarContent />
    </WorkbenchDrawer>
  );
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
