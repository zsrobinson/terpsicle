import { cn } from "cn";
import {
  type ComponentProps,
  memo,
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { CanvasHint } from "~/components/workbench/canvas-hint";
import { breakOn, classesUnderWay } from "~/core/catalog/term-tag";
import { nextPlanName } from "~/core/plans/naming";
import type {
  Connection,
  CourseCode,
  CourseColor,
  Day,
  DrawerSnap,
} from "~/core/schema";
import { parseSectionKey, sectionKey } from "~/core/schema";
import type { SeatsMap } from "~/core/seats";
import {
  DAY_LONG_NAMES,
  type HourRange,
  type Lane,
  MIN_CALENDAR_END,
  MIN_CALENDAR_START,
} from "~/core/time";
import { openSections } from "~/features/courses/actions";
import { CourseContextMenu } from "~/features/courses/course-menu";
import { FirstVisit } from "~/features/courses/first-visit";
import { switchSection, undo } from "~/features/schedule/actions";
import {
  closeToTab,
  currentView,
  openDrill,
  preloadDrill,
} from "~/features/schedule/schedule-nav";
import {
  useGenerateResults,
  useInView,
  useOpenConnection,
  useOpenCourse,
} from "~/features/schedule/schedule-view";
import { useIsSearching } from "~/features/search/search-store";
import { HOVERS, useIsMobile, useMediaQuery } from "~/hooks/use-media-query";
import { useViewportFitsRem } from "~/hooks/use-viewport-rem";
import { readFrame, rememberFrame } from "~/lib/boot-hints";
import {
  peekHeight,
  snapHeights,
  tabBarHeight,
  topBarHeight,
} from "~/lib/drawer-heights";
import { lazyComponent } from "~/lib/lazy-component";
import { useShortcut } from "~/lib/shortcuts";
import { useAcademicCalendar } from "~/state/data-hooks";
import {
  placedDeptsLoaded,
  useActiveTerm,
  usePlanProblemsState,
  useTermCatalog,
  useTermTags,
  useTravel,
} from "~/state/hooks";
import { useWatchedSections } from "~/state/query/seat-watches";
import { useUi } from "~/state/ui-store";
import { RADIUS } from "~/ui/radius";
import { quietTooltips } from "~/ui/tooltip";
import { DayAgenda, DayAgendaSkeleton, useToday, useWeekday } from "./agenda";
import { BlockTools } from "./block-tools";
import {
  BusyBlock,
  blockLinePx,
  ClassBlock,
  classBlockText,
  Ghost,
  laneStyle,
  largeWords,
  MoreBlock,
  moreBlockText,
  type NavProps,
  RemovedSlot,
  TravelBadge,
  TravelPill,
} from "./entries";
import { moveFocus, NAV_KEYS, type NavItem, tabStop } from "./keyboard";
import {
  type CalendarModel,
  type ClassEntry,
  foldColumn,
  ghostLanesFor,
  ghostScrollDelta,
  MAX_GHOST_LANES,
  type PlacedWalk,
  packDay,
  pillsWhileComparing,
  placePills,
  planHours,
  previewOrder,
  stepPreview,
  type Timed,
  textRoom,
} from "./layout";
import {
  type BlockDraft,
  DraftOutline,
  daysBetween,
  snapMinute,
} from "./new-block";
import type { NewBlockPopover as Popup } from "./new-block-popover";
import { finishHints, OneHint, OneHintAnnouncer, useOneHint } from "./one-hint";
import { usePhoneView, useRememberPhoneView } from "./phone-view";
import {
  GenerateHint,
  GhostHint,
  PreviewHint,
  SearchHint,
  UNTIMED_STRIP_HEIGHT,
  UntimedStrip,
  untimedInSnapshots,
} from "./strips";
import { type CalendarView, useCalendarModel } from "./use-calendar-model";
import {
  type CalendarLayout,
  DAY_HEADER_HEIGHT,
  WeekFrame,
} from "./week-frame";

// The week calendar (SPEC §3.3): the plan's classes and blocks, the open
// course's other sections as ghosts, travel pills, and drag to block time.
// Layout is computed in layout.ts; this file draws it and handles input.

const WEEKDAYS: readonly Day[] = ["M", "Tu", "W", "Th", "F"];
const EMPTY_WEEK = "Empty week: nothing on the calendar yet";

// The popup a drag ends with, after the page rather than with it.
const NewBlockPopover = lazyComponent<ComponentProps<typeof Popup>>(
  () => import("./new-block-popover").then((m) => m.NewBlockPopover),
  () => null,
  { Loading: null },
);

export function Calendar() {
  useEffect(() => {
    void NewBlockPopover.preload();
  }, []);
  const view = useCalendarModel();
  const { model, current } = view;
  const shown = useOpenedWith(current);
  // On the Search and Generate tabs, hovering a result shows it here: the
  // hint's row is there before the first hover, so no hover ever moves the
  // grid, and the day names stay in view.
  const sidebarOpen = useUi((s) => s.sidebarOpen);
  // The hint waits for something to hover: Search's results, Generate's.
  // Before that it only takes the grid's top (the empty Search panel says
  // the same thing).
  const generateResults = useGenerateResults();
  const { termId } = useActiveTerm();
  const searching = useIsSearching(termId);
  // Asked as the one thing the week draws of it, so a tool switch that
  // changes nothing here never renders it (schedule/README.md, "Speed").
  const previewing = useInView(({ tab, drill }) =>
    sidebarOpen &&
    !drill &&
    ((tab === "search" && searching) || (tab === "generate" && generateResults))
      ? tab
      : null,
  );
  const noCourses = current?.plan.courses.length === 0;
  useRememberEmpty(current);
  const begun = useInView(
    ({ tab, drill }) => noCourses && (drill !== null || tab === "generate"),
  );
  // Pointing at a result is what its hint is about: no result, or no
  // pointer that hovers, and it has nothing to say.
  const hoverable = useUi((s) => s.searchHoverable);
  const pointer = useMediaQuery(HOVERS);
  const searchHint = previewing === "search" && hoverable && pointer;
  useGhostKeys(view);
  useClearStalePreview(model);
  const bottomInset = useDrawerInset();
  // A phone's day (./agenda) or its week (./phone-view). Opening a course
  // leaves whichever it is; a previewed plan is a week to choose, so it's
  // always the week's.
  const mobile = useIsMobile();
  const phoneView = usePhoneView();
  const drawerRaised = useUi((s) => s.drawerSnap !== "peek");
  const weekFits = useWeekFits();
  const catalog = useTermCatalog(current?.termId ?? null);
  // What the plan on screen has marked Registered (not a previewed plan's).
  const registeredKeys = view.previewing ? null : current?.plan.registered;
  const registered = useMemo(
    () => new Set(registeredKeys ?? []),
    [registeredKeys],
  );
  // Seat watches are the signed-in person's own, not a shared plan's.
  const watched = useWatchedSections(
    current && !current.readOnly ? current.termId : null,
  );
  const hours = useWeekHours(current);
  // A term that isn't in session has no today.
  const shownTerm = current?.termId ?? termId;
  const inSession = useTermTags().now === shownTerm;
  const weekday = useWeekday();
  const { calendar } = useAcademicCalendar(inSession ? shownTerm : null);
  const date = useToday();
  // Nor does one whose classes are over, through its finals and grades.
  const today =
    inSession && shownTerm && classesUnderWay(shownTerm, date, calendar)
      ? weekday
      : null;
  const breakToday = breakOn(date, calendar);
  const problems = usePlanProblemsState();
  // The overlap hint counts what Problems lists.
  const overlaps = problems.problems.filter((p) => p.kind === "overlap").length;
  // Whether the week draws a walk's pill: one fits only in its own gap,
  // so the walk hint waits for one on screen.
  const [pillDrawn, setPillDrawn] = useState(false);
  // One hint at a time, and only while the canvas has nothing else to say
  // (the hints below): ./one-hint.
  const oneHint = useOneHint(
    model && current
      ? {
          plan: current.plan,
          readOnly: current.readOnly || view.previewing !== null,
          problems: problems.checking ? null : problems.problems,
          classOnWeek: model.columns.some((c) =>
            c.entryItems.some((e) => e.kind === "class"),
          ),
          walkPill: pillDrawn,
          canvasBusy:
            view.previewing !== null ||
            model.ghost !== null ||
            previewing !== null,
        }
      : null,
  );

  // The day lists only what has loaded: until every placed section's
  // department is in, it would say "Nothing on Thursday." of a day that
  // has classes, so it keeps its skeleton.
  const classesLoaded =
    current !== null &&
    catalog !== undefined &&
    placedDeptsLoaded(current.plan, catalog);

  // A phone's Day and Week are two ways to read classes: nothing to switch
  // between until there's one, and a previewed plan is the week's own. The
  // switch sits in the drawer, in the same place in both views
  // (./mobile-drawer). While the plan's model or its classes load there's no
  // answer yet, and the last one stands, so the switch doesn't blink out and
  // back between plans.
  const switchable =
    model === null || !classesLoaded
      ? null
      : mobile &&
        weekFits &&
        !view.previewing &&
        model.columns.some((c) => c.entryItems.some((e) => e.kind === "class"));
  useEffect(() => {
    if (switchable !== null) useUi.getState().setCalendarSwitchable(switchable);
  }, [switchable]);
  useEffect(() => () => useUi.getState().setCalendarSwitchable(null), []);

  // With no course yet there's no day to read: the week it'll fill. Large
  // text leaves the week's five columns no room, so the day stands in for
  // it, except where a course's sections need the grid.
  const shows = noCourses ? "week" : phoneView;
  const ghosted = model !== null && model.ghost !== null;
  const phoneDay = mobile && (weekFits ? shows === "day" : !ghosted);
  useRememberPhoneView(mobile && classesLoaded ? shows : null);
  if (!model || !current || (phoneDay && !view.previewing && !classesLoaded))
    return phoneDay ? (
      <DayAgendaSkeleton />
    ) : (
      <WeekFrame
        days={WEEKDAYS}
        // The plan's own hours, as the loaded week fits them, so the hour
        // lines paint where they stay (8am–5pm at 74px an
        // hour, then the plan's 8am–6pm at 67px).
        startMinute={hours.start}
        endMinute={hours.end}
        emptyLabel={EMPTY_WEEK}
        // The No set time strip's room, where the plan's snapshots say it
        // will show.
        bottomHold={hours.untimed ? UNTIMED_STRIP_HEIGHT : 0}
      />
    );
  const empty = model.columns.every(
    (c) => c.entries.length === 0 && c.ghosts.length === 0,
  );
  // An empty plan's way in sits on the week it'll fill (./first-visit in
  // courses), until something's searched, previewed or added. A shared plan
  // can't be added to, so it gets none. Generate's own form is that way in, and
  // an open course or block is past it (an online course draws nothing here), so
  // with one open the week stays clear. A phone's drawer at peek keeps it out of
  // sight, so there the week keeps its way in until the drawer is raised.
  const underway = begun && (mobile ? drawerRaised : sidebarOpen);
  const firstVisit =
    empty &&
    noCourses &&
    !current.readOnly &&
    !view.previewing &&
    previewing === null &&
    !underway;
  if (phoneDay && !firstVisit && !view.previewing)
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <DayAgenda
          model={model}
          today={today}
          breakToday={breakToday}
          titleOf={(code) => catalog?.index.courses.get(code)?.title ?? null}
          registered={registered}
          watched={watched}
          bottomInset={bottomInset}
          // At the end of the day's list, as under the week's grid: above
          // the day's tabs it was a second row of chrome before the first
          // class.
          foot={<UntimedStrip sections={model.untimed} onOpen={openCourse} />}
        />
      </div>
    );

  const ghostColor = model.ghost?.color ?? null;
  const once = oneHint ? <OneHint id={oneHint} overlaps={overlaps} /> : null;
  // On a phone nothing but a one-time hint floats over the days: the drawer
  // says what the week is showing and what a tap does
  // (~/features/schedule/drawer-note).
  const hint = mobile ? (
    drawerRaised ? null : (
      once
    )
  ) : view.previewing ? (
    // A reloaded option has no name until its run is in again: the week is
    // already its, and the hint comes with the name.
    view.previewing.label === null ? null : (
      <PreviewHint
        label={view.previewing.label}
        differ={view.previewing.differ}
        planName={current.plan.name}
      />
    )
  ) : model.ghost && ghostColor ? (
    <GhostHint
      ghost={model.ghost}
      interactive={view.ghostsFromOpenCourse}
      readOnly={current.readOnly}
      color={ghostColor}
    />
  ) : searchHint ? (
    <SearchHint />
  ) : previewing === "generate" ? (
    <GenerateHint />
  ) : (
    once
  );

  return (
    <WeekFrame
      days={model.days}
      startMinute={model.startMinute}
      endMinute={model.endMinute}
      fitStartMinute={model.fitStartMinute}
      fitEndMinute={model.fitEndMinute}
      bottomInset={bottomInset}
      emptyLabel={empty ? EMPTY_WEEK : undefined}
      today={today}
      // Floating over the grid while there's something to say: no second
      // bar under the family bar (docs/decisions.md, "One bar at the top").
      overlay={hint ? <CanvasHint>{hint}</CanvasHint> : null}
      fitKey={current.plan.courses
        .map((c) => `${c.courseCode} ${c.sectionCode}`)
        .join(",")}
      center={firstVisit ? <FirstVisit plan={current.plan} /> : null}
      // Nothing above the weekday names but the bar: Day and Week are in
      // the drawer.
      top={<OneHintAnnouncer id={oneHint} overlaps={overlaps} />}
      // Under the week: whether a class has set times is known only once its
      // department is in, and above the grid its arrival moved the week.
      bottom={<UntimedStrip sections={model.untimed} onOpen={openCourse} />}
      bottomHold={untimedInSnapshots(current.plan) ? UNTIMED_STRIP_HEIGHT : 0}
    >
      {(layout) => (
        <Grid
          model={model}
          layout={layout}
          readOnly={current.readOnly || view.previewing !== null}
          changed={view.previewing?.changed ?? null}
          seats={view.seats}
          watched={watched}
          registered={registered}
          openCode={view.openCourse}
          onPillDrawn={setPillDrawn}
          shown={shown}
        />
      )}
    </WeekFrame>
  );
}

/**
 * The hours the week fits to before its model is built: the open plan's, from
 * its saved sections (`planHours`), else the hours this browser last fitted
 * (the frame snapshot), else 8am–5pm. Keeps the snapshot to the open plan's
 * (docs/RULES.md §1).
 */
function useWeekHours(
  current: CalendarView["current"],
): HourRange & { untimed: boolean } {
  const [remembered] = useState(() => readFrame().hours);
  const own = useMemo(
    () => (current ? planHours(current.plan, current.blocks) : null),
    [current],
  );
  // Whether "No set time" will show, from the same snapshots: the loading
  // week holds its room too.
  const untimed = current ? untimedInSnapshots(current.plan) : null;
  const start = own?.start;
  const end = own?.end;
  useEffect(() => {
    if (start !== undefined && end !== undefined)
      rememberFrame({
        hours: untimed ? { start, end, untimed: true } : { start, end },
      });
  }, [start, end, untimed]);
  if (own) return { ...own, untimed: untimed ?? false };
  if (remembered)
    return {
      start: remembered.start,
      end: remembered.end,
      untimed: remembered.untimed === true,
    };
  return { start: MIN_CALENDAR_START, end: MIN_CALENDAR_END, untimed: false };
}

/**
 * Whether the schedule is as the app made it, for the next visit's first paint
 * (~/features/site/first-visit). A shared one isn't this browser's.
 */
function useRememberEmpty(current: CalendarView["current"]): void {
  const empty =
    current === null || current.readOnly
      ? null
      : current.plan.courses.length === 0 &&
        current.blocks.length === 0 &&
        current.plan.name === nextPlanName([]);
  const id = current?.plan.id;
  useEffect(() => {
    if (empty !== null) rememberFrame({ empty: empty ? id : undefined });
  }, [empty, id]);
}

/**
 * Whether the week's grid has room: about 22rem, five columns of codes. At
 * 200% text a phone has half that, and the day's agenda takes its place.
 */
function useWeekFits(): boolean {
  return useViewportFitsRem(22);
}

/**
 * On a phone, how much of the calendar the drawer covers beyond its peek. The
 * grid gets that much room below it, so anything under the drawer at half can
 * scroll into view, and the empty plan's card fits above it. Read for the snap
 * the drawer is going to, in the render that starts it moving.
 */
function useDrawerInset(): number {
  const mobile = useIsMobile();
  const snap = useUi((s) => s.drawerSnap);
  if (snap !== "half") return 0;
  return Math.max(
    0,
    drawerCoverAt(mobile, "half") - drawerCoverAt(mobile, "peek"),
  );
}

/**
 * The part of the screen where the calendar can be seen: under its day
 * names, above the hint floating over the grid's foot and a phone's drawer.
 */
function visibleBand(
  scroller: HTMLElement,
  drawerCover: number,
): { top: number; bottom: number } {
  const box = scroller.getBoundingClientRect();
  const hint = scroller.parentElement
    ?.querySelector<HTMLElement>("[data-canvas-hint]")
    ?.getBoundingClientRect();
  return {
    top: box.top + DAY_HEADER_HEIGHT,
    bottom: Math.min(
      box.bottom,
      window.innerHeight - drawerCover,
      hint ? hint.top : Number.POSITIVE_INFINITY,
    ),
  };
}

/**
 * Scrolls the calendar, smoothly (or `now`) and only if needed, so one of
 * the items `pick` returns is in view: the first one when none is (with
 * `every`, unless all of them are). On a phone the
 * drawer at half covers the calendar's lower part, where a 12:30 class sits.
 */
function scrollIntoBand(
  grid: HTMLDivElement | null,
  pick: (column: CalendarModel["columns"][number]) => readonly Timed[],
  { model, layout }: { model: CalendarModel; layout: CalendarLayout },
  drawerCover: number,
  {
    whole = false,
    every = false,
    now = false,
  }: { whole?: boolean; every?: boolean; now?: boolean } = {},
): void {
  const scroller = weekScroller(grid);
  if (!grid || !scroller) return;
  const top = grid.getBoundingClientRect().top;
  const delta = ghostScrollDelta(
    model.columns.flatMap((c) =>
      pick(c).map((item) => ({
        top: top + layout.yOf(item.start),
        bottom: top + layout.yOf(item.end),
      })),
    ),
    visibleBand(scroller, drawerCover),
    { whole, every },
  );
  if (delta === 0) return;
  const still =
    now || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // A place, never a distance: Safari on an iPhone, asked during a touch (an
  // option's swipe steps on its pointerup, before touchend), moves the week by
  // the distance and then again by the same once the touch ends. Asked for
  // again, a place is where the week already is.
  scroller.scrollTo({
    top: scroller.scrollTop + delta,
    behavior: still ? "instant" : "smooth",
  });
}

const weekScroller = (grid: HTMLDivElement | null) =>
  grid?.closest<HTMLElement>("[data-calendar-scroll]") ?? null;

/** A course whose sections show, and its section in the plan (its key). */
interface ShownCourse {
  course: string | null;
  placed: string | null;
}

/**
 * The open course and its section in the plan as it opened, for
 * `ScrollToGhosts` to tell an added section from one already there. Kept above
 * the grid, from the details' own open course: the ghosts follow a beat later,
 * so a section added in between would already be there at the grid's first
 * look.
 */
function useOpenedWith(
  current: CalendarView["current"],
): RefObject<ShownCourse> {
  const course = useOpenCourse();
  const planId = current?.plan.id ?? null;
  const section = current?.plan.courses.find(
    (c) => c.courseCode === course,
  )?.sectionCode;
  const shown = useRef<ShownCourse>({ course: null, placed: null });
  // biome-ignore lint/correctness/useExhaustiveDependencies: `section` as the course opened, not each change after
  useEffect(() => {
    // Before the plan is read, nothing says what's in it.
    if (!planId) return;
    shown.current = {
      course,
      placed: course && section ? sectionKey(course, section) : null,
    };
  }, [course, planId]);
  return shown;
}

/** How long a course's opening lasts: its page's push, or the drawer's move. */
const OPENING_MS = 500;

/**
 * When a course's sections start showing (opened, or hovered in search), brings
 * them into view; and when the open course's section in the plan is added or
 * switched, brings that into view.
 *
 * On a phone, opening a course is one movement: the week is on its sections in
 * the frame they're drawn in, never scrolling after it. Closing it puts the
 * week back where it was, unless someone has scrolled it since or changed the
 * course's section, which is then what the week is on.
 */
function ScrollToGhosts({
  grid,
  model,
  layout,
  shown,
}: {
  grid: RefObject<HTMLDivElement | null>;
  model: CalendarModel;
  layout: CalendarLayout;
  shown: RefObject<ShownCourse>;
}): null {
  const mobile = useIsMobile();
  const snap = useUi((s) => s.drawerSnap);
  const ghostCourse = model.ghost?.courseCode ?? null;
  const latest = useRef({ model, layout });
  latest.current = { model, layout };
  const cover = () => drawerCoverAt(mobile, snap);
  // A phone's drawer at full covers the whole calendar: nothing to bring
  // into view until it comes down (a course opened from Search's page
  // lowers it to half, and this runs again then).
  const hidden = mobile && snap === "full";
  /** When the open course's sections were first shown, and where the week was. */
  const opened = useRef<{ course: CourseCode; at: number } | null>(null);
  const before = useRef<{ minute: number; left: number } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `cover` reads mobile and snap, listed
  useLayoutEffect(() => {
    const toGhosts = (now: boolean) =>
      scrollIntoBand(
        grid.current,
        (c) => c.ghostItems,
        latest.current,
        cover(),
        { now },
      );
    if (!mobile) {
      if (!ghostCourse) return;
      const frame = requestAnimationFrame(() => toGhosts(false));
      return () => cancelAnimationFrame(frame);
    }
    if (hidden) return;
    let current = true;
    // Before the paint, once the frame's own layout effects have run (an
    // hour added above scrolls past itself, ./week-frame).
    queueMicrotask(() => {
      const scroller = weekScroller(grid.current);
      if (!current || !scroller) return;
      const { layout } = latest.current;
      if (!ghostCourse) {
        const was = before.current;
        opened.current = null;
        before.current = null;
        if (was && Math.abs(scroller.scrollTop - was.left) <= 1)
          scroller.scrollTop = layout.yOf(was.minute);
        return;
      }
      if (opened.current?.course !== ghostCourse)
        opened.current = { course: ghostCourse, at: performance.now() };
      // The drawer may settle its height a render after the sections show.
      const opening = performance.now() - opened.current.at < OPENING_MS;
      const from = scroller.scrollTop;
      const minute =
        layout.startMinute + (from / Math.max(1, layout.hourHeight)) * 60;
      toGhosts(opening);
      if (opening && scroller.scrollTop !== from)
        before.current = {
          minute: before.current?.minute ?? minute,
          left: scroller.scrollTop,
        };
    });
    return () => {
      current = false;
    };
  }, [ghostCourse, grid, mobile, snap, hidden]);

  const placedKey =
    ghostCourse && model.ghost?.placedCode
      ? `${ghostCourse}-${model.ghost.placedCode}`
      : null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `cover` reads mobile and snap, listed
  useEffect(() => {
    // Sections still on their way: what the course opened with stands (the
    // drawer rising for it runs this first).
    if (!ghostCourse) return;
    const last = shown.current;
    const now = { course: ghostCourse, placed: placedKey };
    // Only a change while the course stays open: opening it is the ghosts'.
    if (
      !placedKey ||
      hidden ||
      last.course !== ghostCourse ||
      last.placed === placedKey
    ) {
      shown.current = now;
      return;
    }
    const frame = requestAnimationFrame(() => {
      // Only once it's done: the drawer moving in this frame cancels it, and
      // the next run still has it to do.
      shown.current = now;
      before.current = null;
      scrollIntoBand(
        grid.current,
        (c) =>
          c.entryItems.filter(
            (e) => e.kind === "class" && e.sectionKey === placedKey,
          ),
        latest.current,
        cover(),
        { whole: true },
      );
    });
    return () => cancelAnimationFrame(frame);
  }, [ghostCourse, placedKey, grid, shown, mobile, snap, hidden]);
  return null;
}

/** How much of the screen a phone's drawer covers at `snap`; none on a desktop. */
function drawerCoverAt(mobile: boolean, snap: DrawerSnap): number {
  if (!mobile || typeof window === "undefined") return 0;
  return snapHeights(window.innerHeight, {
    tabBar: tabBarHeight(),
    topBar: topBarHeight(),
    peek: peekHeight(),
  })[snap];
}

/**
 * An open schedule from Generate (an option) is seen from its first class, in
 * the frame its classes are drawn: the week stays where it is only if every
 * class is already between the day names and the drawer, and otherwise puts the
 * earliest just under the day names. The same on a step to the next one, so
 * options that fit where the week is move nothing. Back to the list puts the
 * week where it was, unless someone has scrolled it since. Its own component:
 * it follows the drawer's snap, which changes none of the week.
 */
function ScrollToOption({
  grid,
  model,
  layout,
}: {
  grid: RefObject<HTMLDivElement | null>;
  model: CalendarModel;
  layout: CalendarLayout;
}): null {
  const mobile = useIsMobile();
  const snap = useUi((s) => s.drawerSnap);
  const option = useInView(({ drill }) =>
    drill?.kind === "generated-plan" ? drill.resultId : null,
  );
  const latest = useRef({ model, layout, option });
  latest.current = { model, layout, option };
  const hidden = mobile && snap === "full";
  /** The option shown, and when: a move then is the opening's own. */
  const shown = useRef<{ option: string; at: number } | null>(null);
  /**
   * Where the week is while no option is open, as a minute: an option's
   * hours (and so its hour height) aren't the plan's, so a pixel taken once
   * it's drawn isn't where the week was.
   */
  const rest = useRef<number | null>(null);
  /** Where the week went back to: the plan's minute when the first option opened. */
  const back = useRef<number | null>(null);
  /** Whether someone scrolled the week since the first option opened. */
  const scrolled = useRef(false);
  /** Where the last commit left the week, to tell a person's scroll from its own. */
  const left = useRef<number | null>(null);
  const minuteOf = (scroller: HTMLElement, at: CalendarLayout) =>
    at.startMinute + (scroller.scrollTop / Math.max(1, at.hourHeight)) * 60;
  useLayoutEffect(() => {
    if (hidden) return;
    let current = true;
    // Before the paint, once the frame's own layout effects have run (an
    // hour added above scrolls past itself, ./week-frame).
    queueMicrotask(() => {
      const scroller = weekScroller(grid.current);
      if (!current || !scroller) return;
      if (!option) {
        if (shown.current && back.current !== null && !scrolled.current)
          scroller.scrollTop = latest.current.layout.yOf(back.current);
        shown.current = null;
        back.current = null;
        return;
      }
      if (shown.current?.option !== option) {
        if (!shown.current) {
          back.current = rest.current;
          scrolled.current = false;
        }
        shown.current = { option, at: performance.now() };
      }
      // The drawer may settle its height a render after the classes show.
      const opening = performance.now() - shown.current.at < OPENING_MS;
      scrollIntoBand(
        grid.current,
        (c) => c.entryItems.filter((e) => e.kind === "class"),
        latest.current,
        drawerCoverAt(mobile, snap),
        { every: true, now: opening },
      );
    });
    return () => {
      current = false;
    };
  }, [option, grid, mobile, snap, hidden]);

  // Every commit, after the one above: where the week now is.
  useLayoutEffect(() => {
    queueMicrotask(() => {
      const scroller = weekScroller(grid.current);
      if (!scroller) return;
      left.current = scroller.scrollTop;
      if (!latest.current.option)
        rest.current = minuteOf(scroller, latest.current.layout);
    });
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: `minuteOf` reads only its arguments
  useEffect(() => {
    const scroller = weekScroller(grid.current);
    if (!scroller) return;
    const onScroll = () => {
      if (Math.abs(scroller.scrollTop - (left.current ?? -2)) <= 1) return;
      left.current = scroller.scrollTop;
      if (latest.current.option) scrolled.current = true;
      else rest.current = minuteOf(scroller, latest.current.layout);
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => scroller.removeEventListener("scroll", onScroll);
  }, [grid]);
  return null;
}

/** Clicking a course anywhere opens its details; clicking it again closes them. */
function openCourse(courseCode: CourseCode) {
  const top = currentView().drill;
  if (top?.kind === "course" && top.courseCode === courseCode) closeToTab();
  else openDrill({ kind: "course", courseCode });
}

function openConnection(connection: Connection) {
  openDrill({ kind: "connection", connectionId: connection.id });
}

/** Hovering a travel pill starts loading connection details' route. */
function preloadConnection() {
  preloadDrill("connection");
}

/** ↑/↓ preview the open course's sections; ↵ switches to the preview. */
function useGhostKeys({ model, current, ghostsFromOpenCourse }: CalendarView) {
  const enabled =
    ghostsFromOpenCourse && Boolean(model?.ghost) && !current?.readOnly;
  // Menus, lists and popups use the arrows and Enter themselves, and so does
  // the calendar: there the arrows move between classes and ghosts (focusing
  // a ghost previews it), and Enter presses what's focused. Anywhere else
  // (the course's own details, most often), ↑/↓/↵ step through the sections.
  const notOnAControl = (event: KeyboardEvent) =>
    !(
      event.target instanceof Element &&
      event.target.closest(
        "[role=menu],[role=listbox],[role=dialog],[role=tablist],[data-slot=popover-content],[data-calendar-grid]",
      )
    );
  // The section the arrows last stepped to, and where focus was.
  const stepped = useRef<{
    from: EventTarget | null;
    to: string | null;
  } | null>(null);
  useShortcut(
    [{ key: "ArrowUp" }, { key: "ArrowDown" }],
    (event) => {
      if (!notOnAControl(event)) return false;
      const ui = useUi.getState();
      const next = stepPreview(
        previewOrder(model?.ghost ?? null),
        // With nothing previewed yet, step from the section in the plan.
        ui.previewSection ?? placedKey(model),
        event.key === "ArrowUp" ? -1 : 1,
      );
      ui.setPreviewSection(next);
      stepped.current = { from: event.target, to: next };
      return true;
    },
    enabled,
  );
  useShortcut(
    { key: "Enter" },
    (event) => {
      if (!notOnAControl(event)) return false;
      const preview = useUi.getState().previewSection;
      const parsed = preview ? parseSectionKey(preview) : null;
      if (!parsed || parsed.courseCode !== model?.ghost?.courseCode)
        return false;
      // A pointer resting on a row previews too: Enter on a button or a link is
      // that control's, unless the arrows stepped to this section from there.
      const byArrows =
        stepped.current?.to === preview &&
        stepped.current?.from === event.target;
      if (
        !byArrows &&
        event.target instanceof Element &&
        event.target.closest("button,a[href],summary,[role=button]")
      )
        return false;
      switchSection(parsed.courseCode, parsed.sectionCode, "keyboard");
      useUi.getState().setPreviewSection(null);
      return true;
    },
    enabled,
  );
}

function placedKey(model: CalendarModel | null): string | null {
  const ghost = model?.ghost;
  return ghost?.placedCode ? `${ghost.courseCode}-${ghost.placedCode}` : null;
}

/** A preview belongs to one course's ghosts; drop it when they go away. */
function useClearStalePreview(model: CalendarModel | null) {
  const ghostCourse = model?.ghost?.courseCode ?? null;
  useEffect(() => {
    const ui = useUi.getState();
    const preview = ui.previewSection;
    if (preview && !preview.startsWith(`${ghostCourse}-`))
      ui.setPreviewSection(null);
  }, [ghostCourse]);
}

interface DragState {
  fromCol: number;
  toCol: number;
  anchor: number;
  current: number;
}

/**
 * The grid's width when it was last measured: what a new one lays out for,
 * so the week isn't drawn twice (for no width, then its own) each time
 * Schedule opens. Measured again before it paints.
 */
let lastWidth = 0;

/**
 * The classes, ghosts and walks. Memoized: most of the week's cost is here,
 * and a hint coming or going over the grid's foot changes none of it.
 */
const Grid = memo(function Grid({
  model,
  layout,
  readOnly,
  changed,
  seats,
  watched,
  registered,
  openCode,
  onPillDrawn,
  shown,
}: {
  model: CalendarModel;
  layout: CalendarLayout;
  /** Whether any walk is drawn (a tight one's pill or badge), for the walk hint. */
  onPillDrawn?: (drawn: boolean) => void;
  readOnly: boolean;
  /** Sections of a previewed plan that differ from the open plan. */
  changed: ReadonlySet<string> | null;
  seats: SeatsMap | null;
  /** Sections with a seat watch on ("Watching"). */
  watched: ReadonlySet<string>;
  /** Sections the plan has marked Registered. */
  registered: ReadonlySet<string>;
  /** The course open in the sidebar. */
  openCode: string | null;
  /** What `ScrollToGhosts` last brought into view, kept by `useOpenedWith`. */
  shown: RefObject<ShownCourse>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(lastWidth);
  const openWalk = useOpenConnection();
  const { travel } = useTravel();
  const [drag, setDrag] = useState<DragState | null>(null);
  const [pending, setPending] = useState<BlockDraft | null>(null);
  const [hint, setHint] = useState<{ x: number; y: number } | null>(null);
  const hintTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const hintRef = useRef<HTMLDivElement>(null);
  // The drag hint covers no class or block: of the four corners around the
  // pointer, the first where it lands clear of every item on the grid, or
  // none at all (it sat over an event card).
  useLayoutEffect(() => {
    const tip = hintRef.current;
    const grid = ref.current;
    if (!hint || !tip || !grid) return;
    const items = [
      ...grid.querySelectorAll<HTMLElement>("button, [role=button]"),
    ].map((el) => el.getBoundingClientRect());
    const box = grid.getBoundingClientRect();
    const { offsetWidth: w, offsetHeight: h } = tip;
    for (const [dx, dy] of [
      [12, 14],
      [12, -14 - h],
      [-12 - w, 14],
      [-12 - w, -14 - h],
    ] as const) {
      const left = box.left + hint.x + dx;
      const top = box.top + hint.y + dy;
      const clear = items.every(
        (r) =>
          r.right <= left ||
          r.left >= left + w ||
          r.bottom <= top ||
          r.top >= top + h,
      );
      if (clear) {
        tip.style.left = `${hint.x + dx}px`;
        tip.style.top = `${hint.y + dy}px`;
        tip.style.visibility = "visible";
        return;
      }
    }
    tip.style.visibility = "hidden";
  }, [hint]);
  const [remembered, setRemembered] = useState<NavItem | null>(null);
  const [learned, setLearned] = useState(false);
  /** The calendar item that has focus, while one does. */
  const focused = useRef<Element | null>(null);
  const mobile = useIsMobile();
  // The class whose tool strip is open (8B), and its block to pop from.
  const [tools, setTools] = useState<{
    key: string;
    courseCode: CourseCode;
    color: CourseColor;
  } | null>(null);
  const toolsAnchor = useRef<HTMLElement | null>(null);
  // A click on a class pops its tool strip, or toggles it shut. On a phone,
  // and on a class whose sections already show, it opens or closes the
  // course as before.
  const clickClass = (entry: ClassEntry, block: HTMLButtonElement) => {
    // The class hint's advice, taken (./one-hint).
    finishHints(["class"]);
    if (mobile || openCode === entry.courseCode) {
      setTools(null);
      openCourse(entry.courseCode);
      return;
    }
    if (tools?.key === entry.key) {
      setTools(null);
      return;
    }
    toolsAnchor.current = block;
    setTools({
      key: entry.key,
      courseCode: entry.courseCode,
      color: entry.color,
    });
  };

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      lastWidth = el.clientWidth;
      setWidth(lastWidth);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useEffect(() => () => clearTimeout(hintTimer.current), []);
  const n = model.columns.length;
  const colWidth = n > 0 ? width / n : 0;
  // Narrow days (a phone, a wide sidebar on a small laptop) fit fewer
  // side-by-side ghosts than the model's desktop default.
  const maxGhostLanes = ghostLanesFor(colWidth);
  const columns = useMemo(
    () =>
      maxGhostLanes >= MAX_GHOST_LANES
        ? model.columns
        : model.columns.map((column) => ({
            ...column,
            ...packDay(
              column.entryItems,
              column.ghostItems,
              maxGhostLanes,
              model.ghost?.courseCode ?? null,
            ),
          })),
    [model.columns, model.ghost, maxGhostLanes],
  );
  const ghostCourse = model.ghost?.courseCode ?? null;
  const bounds = { start: model.startMinute, end: model.endMinute };

  const pointAt = (event: ReactPointerEvent) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect || n === 0) return null;
    const col = Math.min(
      n - 1,
      Math.max(0, Math.floor(((event.clientX - rect.left) / rect.width) * n)),
    );
    const minute =
      model.startMinute + ((event.clientY - rect.top) / layout.hourHeight) * 60;
    return { col, minute: snapMinute(minute, bounds) };
  };
  const onEmpty = (event: { target: EventTarget }) =>
    event.target instanceof HTMLElement &&
    event.target.dataset.empty !== undefined;
  // Looking through a course's sections (its details open, its ghosts on
  // the calendar): a click or tap on empty space ends that, as Esc does,
  // rather than starting a block. Blocks are drawn outside it.
  const browsing = openCode !== null;
  const canDrag = !readOnly && !pending && !browsing;

  // Esc drops the drag. Captured, so the sidebar's Esc doesn't also go back.
  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setDrag(null);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [dragging]);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    // Touch scrolls the calendar; on phones, blocks come from Courses.
    if (!canDrag || event.button !== 0 || event.pointerType === "touch") return;
    if (!onEmpty(event)) return;
    const at = pointAt(event);
    if (!at) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    clearTimeout(hintTimer.current);
    setHint(null);
    setDrag({
      fromCol: at.col,
      toCol: at.col,
      anchor: at.minute,
      current: at.minute,
    });
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (drag) {
      const at = pointAt(event);
      if (at) setDrag({ ...drag, toCol: at.col, current: at.minute });
      return;
    }
    clearTimeout(hintTimer.current);
    setHint(null);
    if (!canDrag || event.pointerType === "touch" || !onEmpty(event)) return;
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    hintTimer.current = setTimeout(() => setHint({ x, y }), 600);
  };
  const onPointerUp = () => {
    if (!drag) return;
    const start = Math.min(drag.anchor, drag.current);
    const end = Math.max(drag.anchor, drag.current);
    setDrag(null);
    // A click, not a drag: nothing to block.
    if (end - start < 15) return;
    setPending({
      days: daysBetween(model.days, drag.fromCol, drag.toCol),
      start,
      end,
    });
  };

  const draft: BlockDraft | null = drag
    ? {
        days: daysBetween(model.days, drag.fromCol, drag.toCol),
        start: Math.min(drag.anchor, drag.current),
        end: Math.max(drag.anchor, drag.current),
      }
    : pending;
  const draftBox = (start: number, end: number) => ({
    top: layout.yOf(start),
    height: Math.max(4, layout.yOf(end) - layout.yOf(start)),
    left: 3,
    right: 3,
  });

  // The keyboard (keyboard.ts): one Tab stop, arrows between everything.
  // Each pill only in its own gap, whole; else a tight walk's badge on the
  // class it goes to, or nothing.
  const pillScale = blockLinePx() / 16;
  const large = largeWords(colWidth, layout.hourHeight);
  const days = columns.map((unfolded, col) => {
    // Side-by-side classes too narrow to name fold into "+N"; while a
    // course's sections show, in a column too narrow for them to share
    // their lanes, the classes lie under them instead (`foldColumn`).
    const { entries, ghosts, more } = foldColumn(
      unfolded,
      colWidth,
      maxGhostLanes,
      ghostCourse,
    );
    const column = { ...unfolded, entries, ghosts };
    // A badge goes only where it meets none of its block's words, which
    // keep their top (`classBlockText`, `moreBlockText`).
    const textHeight = (e: Lane<Timed>) =>
      Math.min(
        layout.yOf(e.end) - layout.yOf(e.start),
        textRoom(e, ghosts, layout.yOf, colWidth) ?? Number.POSITIVE_INFINITY,
      );
    const widthOf = (e: Lane<Timed>) =>
      colWidth > 0 ? colWidth / e.lanes - 4 : null;
    const walks = placePills(
      pillsWhileComparing(column.pills, ghostCourse),
      entries,
      layout.yOf,
      colWidth,
      pillScale,
      more,
    ).flatMap((w): PlacedWalk[] => {
      if (w.form !== "badge") return [w];
      const target = entries.find((e) => e.key === w.target);
      const folded = more.find((m) => m.key === w.target);
      const corner =
        target?.kind === "class"
          ? classBlockText(
              target,
              widthOf(target),
              textHeight(target),
              true,
              large,
            ).badge
          : folded
            ? moreBlockText(folded, widthOf(folded), textHeight(folded), true)
                .badge
            : false;
      // Its bottom corner where its words leave it room, else riding its
      // top corner, else not drawn (Problems lists it).
      if (corner) return [w];
      return w.over ? [{ ...w, box: w.over }] : [];
    });
    return {
      column,
      col,
      more,
      walks: pillsWhileComparing(column.pills, ghostCourse).length,
      pills: walks,
      // The blocks that hold a walk's badge, which keep its corner clear.
      badged: new Set(
        walks.flatMap((w) => (w.form === "badge" ? [w.target] : [])),
      ),
    };
  });
  const pillDrawn = days.some((day) => day.pills.length > 0);
  useEffect(() => onPillDrawn?.(pillDrawn), [onPillDrawn, pillDrawn]);
  useEffect(() => () => onPillDrawn?.(false), [onPillDrawn]);
  const navItems: NavItem[] = days.flatMap(({ column, col, pills, more }) => [
    ...column.entries.map((e) => ({
      key: `c:${e.key}`,
      col,
      start: e.start,
      lane: e.lane,
    })),
    ...more.map((m) => ({
      key: `c:${m.key}`,
      col,
      start: m.start,
      lane: m.lane,
    })),
    ...column.ghosts
      .filter((g) => !g.overlay)
      .map((g) => ({ key: `g:${g.key}`, col, start: g.start, lane: g.lane })),
    ...pills.map((placed) =>
      placed.form === "badge"
        ? {
            key: `p:${column.day}:${placed.key}`,
            col,
            start: placed.walks[0]?.at ?? 0,
          }
        : {
            key: `p:${column.day}:${placed.pill.key}`,
            col,
            start: placed.pill.at,
          },
    ),
  ]);
  const stop = tabStop(
    navItems,
    remembered?.key ?? null,
    days.flatMap(({ column }) =>
      column.entries
        .filter((e) => e.kind === "class" && e.courseCode === ghostCourse)
        .map((e) => `c:${e.key}`),
    ),
    remembered,
  );
  const nav = (key: string): NavProps => ({
    "data-nav-key": key,
    tabIndex: key === stop ? 0 : -1,
    // Said once, as focus first arrives, until the arrows have been used.
    ...(key === stop && !learned ? { "aria-describedby": KEYS_ID } : {}),
  });
  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const move = NAV_KEYS[event.key];
    if (!move || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.shiftKey) return;
    const from =
      event.target instanceof Element
        ? event.target.closest("[data-nav-key]")?.getAttribute("data-nav-key")
        : null;
    if (!from) return;
    // At the edge of a day or the week too: the arrows stay the calendar's
    // (no page scroll, no section preview) while focus is on it.
    event.preventDefault();
    const next = moveFocus(navItems, from, move);
    if (!next) return;
    setLearned(true);
    ref.current
      ?.querySelector<HTMLElement>(`[data-nav-key="${CSS.escape(next)}"]`)
      ?.focus();
  };
  const onFocus = (event: ReactFocusEvent<HTMLDivElement>) => {
    const key = event.target
      .closest("[data-nav-key]")
      ?.getAttribute("data-nav-key");
    if (key) {
      setRemembered(navItems.find((i) => i.key === key) ?? null);
      focused.current = event.target;
    }
  };
  const onBlur = (event: ReactFocusEvent<HTMLDivElement>) => {
    // Leaving for somewhere else. A focused ghost that's switched to is
    // removed instead, which fires no blur: the effect below catches that.
    if (event.relatedTarget) focused.current = null;
  };
  // Switching to a ghost replaces it with the class it becomes. Focus would
  // fall to the page; it goes to the course's new class instead (WCAG 2.4.3).
  useEffect(() => {
    const was = focused.current;
    if (!was || was.isConnected || !stop) return;
    focused.current = null;
    const active = document.activeElement;
    if (active && active !== document.body) return;
    // No tooltip over the class that just appeared: it would hide it, and
    // take the next Esc.
    quietTooltips();
    ref.current
      ?.querySelector<HTMLElement>(`[data-nav-key="${CSS.escape(stop)}"]`)
      ?.focus({ preventScroll: true });
  });

  return (
    // Key and focus events bubble up from the buttons inside (the roving
    // tabindex); the wrapper itself is never focused or pressed.
    // biome-ignore lint/a11y/noStaticElementInteractions: see above
    <div
      ref={ref}
      role="presentation"
      data-calendar-grid=""
      className={cn("absolute inset-0 flex", canDrag && "cursor-crosshair")}
      onPointerDown={onPointerDown}
      onClick={(event) => {
        if (browsing && onEmpty(event)) closeToTab();
      }}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => setDrag(null)}
      onPointerLeave={() => {
        clearTimeout(hintTimer.current);
        setHint(null);
      }}
      onKeyDown={onKeyDown}
      onFocus={onFocus}
      onBlur={onBlur}
    >
      {/* Their own components: they follow the drawer's snap, which
          changes none of the week, so a raise or lower renders them and not
          the grid's classes. */}
      <ScrollToGhosts grid={ref} model={model} layout={layout} shown={shown} />
      <ScrollToOption grid={ref} model={model} layout={layout} />
      <p id={KEYS_ID} className="sr-only">
        Arrow keys move around the calendar: left and right change the day, up
        and down go through the day. To block off time, use Add a block in
        Courses.
      </p>
      {days.map(({ column, pills, more, walks, badged }) => {
        // Reading order is time order, so a screen reader hears "STAT400,
        // 8 min walk, CMSC351" the way the day goes.
        const things: { start: number; lane: number; node: ReactNode }[] = [];
        for (const entry of column.entries) {
          const style = laneStyle(entry, layout.yOf);
          // Its words only above a section drawn over it (`textRoom`).
          const covered = textRoom(entry, column.ghosts, layout.yOf, colWidth);
          const full = layout.yOf(entry.end) - layout.yOf(entry.start);
          const height = covered === null ? full : Math.min(full, covered);
          const width = colWidth > 0 ? colWidth / entry.lanes - 4 : null;
          const badge = badged.has(entry.key);
          things.push({
            start: entry.start,
            lane: entry.lane,
            node:
              entry.kind === "block" ? (
                <BusyBlock
                  key={entry.key}
                  entry={entry}
                  height={height}
                  large={large}
                  style={style}
                  width={width}
                  nav={nav(`c:${entry.key}`)}
                />
              ) : entry.removed ? (
                <RemovedSlot
                  key={entry.key}
                  entry={entry}
                  width={width}
                  style={style}
                  onUndo={() => undo("place")}
                  nav={nav(`c:${entry.key}`)}
                />
              ) : readOnly ? (
                <ClassBlock
                  key={entry.key}
                  entry={entry}
                  height={height}
                  selected={ghostCourse === entry.courseCode}
                  changed={changed?.has(entry.sectionKey) ?? false}
                  watching={watched.has(entry.sectionKey)}
                  registered={registered.has(entry.sectionKey)}
                  open={openCode === entry.courseCode}
                  onOpen={() => openCourse(entry.courseCode)}
                  badge={badge}
                  large={large}
                  style={style}
                  width={width}
                  nav={nav(`c:${entry.key}`)}
                />
              ) : (
                // A right click, or a long press on a phone: its row's menu.
                <CourseContextMenu
                  key={entry.key}
                  courseCode={entry.courseCode}
                  sectionCode={entry.sectionCode}
                  color={entry.color}
                >
                  <ClassBlock
                    entry={entry}
                    height={height}
                    selected={ghostCourse === entry.courseCode}
                    changed={changed?.has(entry.sectionKey) ?? false}
                    watching={watched.has(entry.sectionKey)}
                    registered={registered.has(entry.sectionKey)}
                    open={openCode === entry.courseCode}
                    onOpen={(block) => clickClass(entry, block)}
                    tools={mobile ? undefined : tools?.key === entry.key}
                    onSections={
                      mobile
                        ? undefined
                        : () => {
                            setTools(null);
                            openSections(entry.courseCode);
                          }
                    }
                    badge={badge}
                    large={large}
                    style={style}
                    width={width}
                    nav={nav(`c:${entry.key}`)}
                  />
                </CourseContextMenu>
              ),
          });
        }
        for (const entry of more)
          things.push({
            start: entry.start,
            lane: entry.lane,
            node: (
              <MoreBlock
                key={entry.key}
                entry={entry}
                style={laneStyle(entry, layout.yOf)}
                width={colWidth > 0 ? colWidth / entry.lanes - 4 : null}
                height={Math.min(
                  layout.yOf(entry.end) - layout.yOf(entry.start),
                  textRoom(entry, column.ghosts, layout.yOf, colWidth) ??
                    Number.POSITIVE_INFINITY,
                )}
                badge={badged.has(entry.key)}
                onOpenCourse={openCourse}
                nav={nav(`c:${entry.key}`)}
              />
            ),
          });
        for (const ghost of column.ghosts)
          things.push({
            start: ghost.start,
            lane: ghost.lane,
            node: (
              <Ghost
                key={ghost.key}
                entry={ghost}
                height={layout.yOf(ghost.end) - layout.yOf(ghost.start)}
                width={colWidth > 0 ? colWidth / ghost.lanes - 4 : null}
                readOnly={readOnly}
                seats={seats}
                style={laneStyle(ghost, layout.yOf)}
                nav={ghost.overlay ? null : nav(`g:${ghost.key}`)}
              />
            ),
          });
        for (const placed of pills) {
          if (placed.form === "badge") {
            const ids = placed.walks.map((p) => p.connection.id);
            things.push({
              // Read just before its class, the walk into it.
              start: placed.walks[0]?.at ?? 0,
              lane: 0,
              node: (
                <TravelBadge
                  key={placed.key}
                  walks={placed.walks}
                  verdict={placed.verdict}
                  box={placed.box}
                  travel={travel}
                  selected={openWalk !== null && ids.includes(openWalk)}
                  onOpen={openConnection}
                  onIntent={preloadConnection}
                  nav={nav(`p:${column.day}:${placed.key}`)}
                />
              ),
            });
            continue;
          }
          const { pill } = placed;
          const selected = openWalk === pill.connection.id;
          things.push({
            start: pill.at,
            lane: 0,
            node: (
              <TravelPill
                key={pill.key}
                pill={pill}
                top={placed.top}
                x={placed.x}
                travel={travel}
                selected={selected}
                onOpen={openConnection}
                onIntent={preloadConnection}
                nav={nav(`p:${column.day}:${pill.key}`)}
              />
            ),
          });
        }
        things.sort((a, b) => a.start - b.start || a.lane - b.lane);
        return (
          // Screen readers hear which day they're in as they move through.
          // biome-ignore lint/a11y/useSemanticElements: a day isn't a form, so not a <fieldset>
          <div
            key={column.day}
            role="group"
            aria-label={DAY_LONG_NAMES[column.day]}
            data-empty=""
            data-day={column.day}
            // The day's walks, drawn or not (a pill where its gap holds
            // one, else a tight one's badge): what
            // e2e/travel-pills.spec.ts counts against.
            data-walks={walks}
            className="relative h-full min-w-0 flex-1"
          >
            {things.map((thing) => thing.node)}
            {draft?.days.includes(column.day) ? (
              <DraftOutline
                style={draftBox(draft.start, draft.end)}
                range={
                  // Its times once, in the drag's first day (week order).
                  draft.days[0] === column.day ? draft : undefined
                }
              />
            ) : null}
            {pending && pending.days[0] === column.day ? (
              <NewBlockPopover
                draft={pending}
                anchorStyle={{
                  ...draftBox(pending.start, pending.end),
                  // Anchor at the last dragged column, so the popup sits beside it.
                  right: -(pending.days.length - 1) * colWidth - 3,
                }}
                onDone={() => setPending(null)}
              />
            ) : null}
          </div>
        );
      })}
      {tools ? (
        <BlockTools
          anchor={toolsAnchor}
          courseCode={tools.courseCode}
          color={tools.color}
          placed
          onSections={() => openSections(tools.courseCode)}
          onClose={() => setTools(null)}
        />
      ) : null}
      {hint ? (
        <div
          ref={hintRef}
          role="tooltip"
          className={cn(
            "pointer-events-none absolute z-40 flex items-center gap-1.5 border border-transparent bg-fg px-2 py-1 text-bg text-xs",
            RADIUS.row,
          )}
          // Placed once it's measured, clear of the grid's items (above).
          style={{ left: hint.x + 12, top: hint.y + 14, visibility: "hidden" }}
        >
          {/* The keyboard's way in is Courses' "Add a block" (WCAG
              2.5.7). */}
          Drag to block off time, or add one in Courses
        </div>
      ) : null}
    </div>
  );
});

/** The calendar's keys, described to a screen reader as focus first arrives. */
const KEYS_ID = "calendar-keys";
