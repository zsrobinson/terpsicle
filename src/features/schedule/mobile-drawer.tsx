import { useEffect, useRef } from "react";
import {
  type DrawerPeek,
  WorkbenchDrawer,
} from "~/components/workbench/drawer";
import type { RailTab } from "~/core/schema";
import { CalendarViewSwitch } from "~/features/calendar/view-switch";
import { useCatalog } from "~/state/catalog-store";
import { useCreditsLabel, useCurrentPlan, useTermCatalog } from "~/state/hooks";
import { type DrawerSnap, useUi } from "~/state/ui-store";
import { useDrawerNote } from "./drawer-note";
import { ScheduleDrawerStrip } from "./drawer-strip";
import { currentView } from "./schedule-nav";
import { drillName } from "./schedule-view";
import { SidebarContent } from "./sidebar";
import { useSidebarStack } from "./sidebar-stack";
import { CALENDAR_MAIN_ID } from "./skip-links";
import { tabById } from "./tabs";

// Phones (SPEC §2; docs/PRODUCT-MODEL.md §2.3): the scheduler's sidebar in
// the workbench's bottom drawer. It rests at peek as you arrive, whatever
// the address, so the calendar is what you see and nothing moves as the
// plan's rows come in. Its header is the tool strip; a drill-in's Back row
// takes the strip's place. What moves it on its own is the scheduler's: a
// tool or a drill-in opened from elsewhere (a shortcut, the calendar)
// raises a resting drawer to half; reading a course on the calendar keeps
// the calendar in view; and a plan of bookmarks alone shows them. A first
// visit rests at peek: an empty plan's way in is on the canvas (the
// calendar's empty state).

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
  // dev keeps the ref).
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

  // A plan of bookmarks alone (Plan's "View schedule" makes one, and so
  // does the first visit's "Add" from the four-year plan) has nothing on its
  // calendar and its courses in the drawer: open to half to show them, once.
  // An empty plan stays at peek: its way in is on the canvas.
  const courses = useCurrentPlan()?.plan.courses;
  const bookmarksOnly =
    courses !== undefined &&
    courses.length > 0 &&
    courses.every((c) => c.sectionCode === null);
  const shown = useRef(false);
  useEffect(() => {
    if (!bookmarksOnly || shown.current) return;
    shown.current = true;
    const here = currentView();
    if (here.tab === "courses" && !here.drill && getSnap() === "peek")
      setSnap("half");
  }, [bookmarksOnly, setSnap]);

  const switchable = useUi((s) => s.calendarSwitchable);
  const note = useDrawerNote(view);
  return (
    <WorkbenchDrawer
      snap={snap}
      getSnap={getSnap}
      onSnap={setSnap}
      title="Sidebar"
      peek={useSchedulePeek(note.resting)}
      note={note.raised}
      // A drill-in's Back and name are its header: one row, not two.
      header={depth > 0 ? null : <ScheduleDrawerStrip />}
      // Day and Week, in one place for both views and every tool. Until
      // the calendar knows whether there's a week to switch to, the
      // switch's room is kept, so it doesn't push in once it does.
      corner={
        switchable === null ? (
          <div inert className="invisible">
            <CalendarViewSwitch />
          </div>
        ) : switchable ? (
          <CalendarViewSwitch controls={CALENDAR_MAIN_ID} />
        ) : null
      }
    >
      <SidebarContent />
    </WorkbenchDrawer>
  );
}

/**
 * What the resting drawer says: the tool and its one line, or the object a
 * drill-in is about, with what the week is showing of it (`note`).
 * Courses counts the plan ("4 courses, 14 credits") once the catalog can add
 * its credits; other tools give their name alone, since their figures (the
 * problem count) have a home in the bar.
 */
function useSchedulePeek(note: string | null): DrawerPeek {
  const { view, stack } = useSidebarStack();
  const current = useCurrentPlan();
  const credits = useCreditsLabel();
  const catalog = useTermCatalog(current?.termId ?? null);
  const termsFailed = useCatalog((s) => s.termsState === "error");
  const failed = termsFailed || catalog?.manifestState === "error";
  const top = stack.at(-1);
  if (top) return { name: drillName(top), ...(note ? { status: note } : null) };
  const name = tabById(view.tab).label;
  if (view.tab !== "courses") return { name };
  // Until the plan and its courses' departments are in, the credits would
  // count only what's loaded ("0 credits", then "16"): a skeleton instead.
  // The catalog failed: the counts never come, and the canvas says so.
  if (failed) return { name };
  if (!current) return { name, status: null };
  if (current.plan.courses.length === 0)
    return { name, status: "No courses yet" };
  // Null while the credits would be wrong (~/state/hooks).
  if (!credits) return { name, status: null };
  const placed = current.plan.courses.filter(
    (c) => c.sectionCode !== null,
  ).length;
  const count = `${placed} ${placed === 1 ? "course" : "courses"}`;
  return { name, status: `${count}, ${credits}` };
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
