import { useCallback, useEffect, useMemo, useRef } from "react";
import {
  type DrawerPeek,
  type SnapBy,
  snapNextAtOnce,
  WorkbenchDrawer,
} from "~/components/workbench/drawer";
import { DrawerNoteProvider } from "~/components/workbench/drawer-note";
import {
  createDrawerReturn,
  movesDrawer,
} from "~/components/workbench/drawer-return";
import { COURSE_PATH, RESULT_PATH } from "~/core/routing/schedule-location";
import { CalendarViewSwitch } from "~/features/calendar/view-switch";
import { indexOf } from "~/lib/history-index";
import { holdTransitions, takeBrowserAnimatedPop } from "~/lib/view-transition";
import { useCatalog } from "~/state/catalog-store";
import { useGenerateRun } from "~/state/generate-run-store";
import { useCreditsLabel, useCurrentPlan, useTermCatalog } from "~/state/hooks";
import { type DrawerSnap, useUi } from "~/state/ui-store";
import { useDrawerNote } from "./drawer-note";
import { ScheduleDrawerStrip } from "./drawer-strip";
import { arrivingNow, currentView, isArrival } from "./schedule-nav";
import { drillName, useEntryState, useViewInUrl } from "./schedule-view";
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
// the calendar in view. Back restores the results even after a drag.
// A plan of bookmarks alone shows them. A first
// visit rests at peek: an empty plan's way in is on the canvas (the
// calendar's empty state).

const getSnap = (): DrawerSnap => useUi.getState().drawerSnap;

/**
 * Course details and a generated plan are read on the calendar: every
 * section as a ghost, or the plan previewed (docs/UX-REVIEW.md §3.6). Opening
 * one while the drawer is full lowers it to half, so the calendar shows.
 */
const READ_ON_THE_CALENDAR = new Set(["course", "generated-plan"]);
const readOnTheCalendar = (pathname: string) =>
  [COURSE_PATH, RESULT_PATH].some((path) =>
    pathname.startsWith(path.slice(0, path.indexOf("$"))),
  );

export function MobileDrawer() {
  const snap = useUi((s) => s.drawerSnap);
  const setSnap = useUi((s) => s.setDrawerSnap);
  const { view, stack } = useSidebarStack();
  const tab = view.tab;
  const depth = stack.length;
  const index = useEntryState(indexOf);
  const top = stack.at(-1)?.kind;
  const drawer = useRef(createDrawerReturn()).current;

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

  // A move to another tool, or deeper, that the drawer didn't make itself
  // (a shortcut, ⌘K, the calendar's blocks, a link) raises a resting
  // drawer to half, so what it opened shows; one read on the calendar brings
  // a full drawer down to half. The strip's own taps happen at half or full,
  // and leave it there: a tool is a tab, not a push. Back puts it back.
  // Arriving isn't a move: the first view is where `last` starts, and what
  // the app writes as the page arrives (a link's course over its tab, the
  // saved course a plain `/schedule` opens, shown before the URL names it)
  // is the arrival still, however much deeper it is. `snap` is where the
  // drawer was as the view changed: focus moving into the details may have
  // raised it since.
  const arrivalEntry = useEntryState(isArrival);
  const named = useViewInUrl();
  const arriving = arrivalEntry || !named;
  const last = useRef({ tab, depth, index });
  useEffect(() => {
    const was = last.current;
    last.current = { tab, depth, index };
    if (arriving && index >= was.index) return;
    // The details' own Back closes them in place where there's no entry to
    // go back to (plain `/schedule` names no view).
    const closed = index === was.index && depth < was.depth;
    if (index < was.index || closed) {
      const to = drawer.back(closed ? index - 1 : index);
      if (to && takeBrowserAnimatedPop()) snapNextAtOnce();
      if (to) setSnap(to);
      return;
    }
    const deeper = depth > was.depth;
    const raises = snap === "peek" && (deeper || tab !== was.tab);
    const lowers =
      snap === "full" &&
      deeper &&
      top !== undefined &&
      READ_ON_THE_CALENDAR.has(top);
    // The results and the course have independent heights, even when
    // opening the course didn't have to move the drawer.
    const preserve =
      deeper &&
      was.depth === 0 &&
      was.tab === "search" &&
      top === "course" &&
      snap !== "peek";
    if (index > was.index && (raises || lowers || preserve))
      drawer.leaving(was.index, snap, { preserve });
    if (raises || lowers) setSnap("half");
  }, [tab, depth, index, arriving, top, snap, drawer, setSnap]);

  // Known before the page changes: where this moves the drawer, that's the
  // one thing that moves.
  useEffect(
    () =>
      holdTransitions(
        (move) =>
          // An arrival's own entries come in still, as the page does.
          (move.type === "push" && arrivingNow()) ||
          movesDrawer(move, getSnap(), drawer, readOnTheCalendar),
      ),
    [drawer],
  );

  const onSnap = useCallback(
    (next: DrawerSnap, by: SnapBy) => {
      if (by === "person") drawer.forget();
      setSnap(next);
    },
    [drawer, setSnap],
  );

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
  // Day and Week, at the end of the drawer's first row, at rest and raised,
  // whatever the tool. Until the calendar knows whether there's a week to
  // switch to, the switch's room is kept, so it doesn't push in once it does.
  const viewSwitch = useMemo(
    () =>
      switchable === null ? (
        <div inert className="invisible">
          <CalendarViewSwitch />
        </div>
      ) : switchable ? (
        <CalendarViewSwitch
          controls={CALENDAR_MAIN_ID}
          // Full covers the calendar: what was asked for shows.
          onChosen={() => {
            if (getSnap() === "full") setSnap("half");
          }}
        />
      ) : null,
    [switchable, setSnap],
  );
  // The same elements while the view stands, so a move of the drawer (its
  // snap) renders the drawer and not the tools' strip or the panel's rows.
  const strip = useMemo(
    () => (depth > 0 ? null : <ScheduleDrawerStrip end={viewSwitch} />),
    [depth, viewSwitch],
  );
  const panel = useMemo(() => <SidebarContent />, []);
  return (
    <WorkbenchDrawer
      snap={snap}
      getSnap={getSnap}
      onSnap={onSnap}
      title="Sidebar"
      peek={{ ...useSchedulePeek(note.resting), corner: viewSwitch }}
      // A drill-in's Back and name are its header: one row, not two.
      header={strip}
    >
      {/* At full a course covers the week its note is about. */}
      <DrawerNoteProvider
        text={snap === "full" && depth > 0 ? null : note.raised}
        of={depth > 0 ? "drill" : "tool"}
        end={viewSwitch}
      >
        {panel}
      </DrawerNoteProvider>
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
  const missing = useGenerateRun((s) => s.missingOption);
  const top = stack.at(-1);
  if (top) return { name: drillName(top), ...(note ? { status: note } : null) };
  const name = tabById(view.tab).label;
  if (view.tab === "generate" && missing)
    return { name, status: "Option unavailable" };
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
