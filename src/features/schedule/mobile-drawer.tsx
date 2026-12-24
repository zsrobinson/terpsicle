import { useRouter } from "@tanstack/react-router";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import {
  type DrawerPeek,
  snapNextAtOnce,
  WorkbenchDrawer,
} from "~/components/workbench/drawer";
import { DrawerNoteProvider } from "~/components/workbench/drawer-note";
import {
  createDrawerReturn,
  movesDrawer,
} from "~/components/workbench/drawer-return";
import { termLabel } from "~/core/catalog/terms";
import { COURSE_PATH, RESULT_PATH } from "~/core/routing/schedule-location";
import { ScheduleHistoryStateSchema } from "~/core/schema/schedule-url";
import { CalendarViewSwitch } from "~/features/calendar/view-switch";
import { asksSearch } from "~/features/search/search-url";
import { indexOf } from "~/lib/history-index";
import { holdTransitions, takeBrowserAnimatedPop } from "~/lib/view-transition";
import { useCatalog } from "~/state/catalog-store";
import { useGenerateRun } from "~/state/generate-run-store";
import { useCreditsLabel, useCurrentPlan, useTermCatalog } from "~/state/hooks";
import { type DrawerSnap, useUi } from "~/state/ui-store";
import { useDrawerNote } from "./drawer-note";
import { ScheduleDrawerStrip } from "./drawer-strip";
import { planLabel } from "./plan-label";
import { arrivingNow, currentView, isArrival } from "./schedule-nav";
import { drillName, useEntryState, useViewInUrl } from "./schedule-view";
import { SidebarContent } from "./sidebar";
import { useSidebarStack } from "./sidebar-stack";
import { CALENDAR_MAIN_ID } from "./skip-links";
import { tabById } from "./tabs";

// Phones (SPEC §2; docs/PRODUCT-MODEL.md §2.3): the scheduler's sidebar in the
// workbench's bottom drawer. It rests at peek as you arrive (at half on a link
// to a search's results, or from Home's count of problems), so nothing moves as the plan's rows come in. What
// moves it on its own: a tool or a drill-in opened from elsewhere (a shortcut, the calendar)
// raises a resting drawer to half; reading a course on the calendar keeps the
// calendar in view; Back returns each layer at the height it had
// (../../components/workbench/drawer-return.ts); and a plan of bookmarks alone
// shows them.

const getSnap = (): DrawerSnap => useUi.getState().drawerSnap;

/**
 * Course details and a generated plan are read on the calendar: every section
 * as a ghost, or the plan previewed. Opening one while the drawer is full
 * lowers it to half, so the calendar shows.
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

  // An arrival rests at peek, wherever the drawer was when you left: the
  // calendar is what you see, and nothing moves as the plan loads. Two open to
  // half, at once, since their answer is in the panel and the calendar has none
  // of it: an address that asks Search for something, and a link that says it's
  // to what the panel holds (Home's count of problems). Once per mount
  // (StrictMode's second run in dev keeps the ref).
  const router = useRouter();
  const arrived = useRef(false);
  // Before it's painted, so it's never seen at the other height.
  useLayoutEffect(() => {
    if (arrived.current) return;
    arrived.current = true;
    const { panel } = ScheduleHistoryStateSchema.parse(
      router.history.location.state,
    );
    const rest = panel || asksSearch(router) ? "half" : "peek";
    if (getSnap() === rest) return;
    if (rest === "half") snapNextAtOnce();
    setSnap(rest);
  }, [router, setSnap]);

  // A move to another tool, or deeper, that the drawer didn't make itself (a
  // shortcut, ⌘K, the calendar's blocks, a link) raises a resting drawer to
  // half; one read on the calendar brings a full drawer down to half. The
  // strip's own taps leave it where it is: a tool is a tab, not a push.
  // Arriving isn't a move: the first view is where `last` starts, and what the
  // app writes as the page arrives (a link's course over its tab, the saved
  // course a plain `/schedule` opens) is the arrival still. `snap` is where the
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
    // The layer left keeps its height for Back, moved or not.
    if (index > was.index) drawer.leaving(was.index, snap);
    if (!raises && !lowers) return;
    // The tool's field may have taken focus in this same commit (a slow
    // phone mounts the panel with the move) and raised the drawer to full:
    // that raise stands, as a tap on the field would.
    if (raises && getSnap() === "full") return;
    setSnap("half");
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
      onSnap={setSnap}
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
 * drill-in is about, with what the week is showing of it (`note`). Courses
 * counts the plan once the catalog can add its credits; other tools give their
 * name alone, since their figures have a home in the bar.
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
  // A phone's bar has room for a shared link's mark, not its words or its term,
  // and a friend opening one sees this row first. Both are in the link, so
  // they're here before the catalog is.
  if (current?.source === "shared")
    return { name: planLabel(current), status: termLabel(current.termId) };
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
