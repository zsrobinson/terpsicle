import { cn } from "cn";
import {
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
import type { Connection, CourseCode, CourseColor, Day } from "~/core/schema";
import { parseSectionKey } from "~/core/schema";
import { isFiltering } from "~/core/search/filters";
import type { SeatsMap } from "~/core/seats";
import {
  DAY_LONG_NAMES,
  type HourRange,
  MIN_CALENDAR_END,
  MIN_CALENDAR_START,
} from "~/core/time";
import { CourseContextMenu } from "~/features/courses/courses-panel";
import { FirstVisit } from "~/features/courses/first-visit";
import { switchSection, undo } from "~/features/schedule/actions";
import {
  closeToTab,
  currentView,
  openDrill,
  preloadDrill,
} from "~/features/schedule/schedule-nav";
import {
  useScheduleView,
  useTabSearch,
} from "~/features/schedule/schedule-view";
import { useTermSearch } from "~/features/search/search-store";
import { useIsMobile } from "~/hooks/use-media-query";
import { useViewportFitsRem } from "~/hooks/use-viewport-rem";
import { readFrame, rememberFrame } from "~/lib/boot-hints";
import {
  peekHeight,
  snapHeights,
  tabBarHeight,
  topBarHeight,
} from "~/lib/drawer-heights";
import { useShortcut } from "~/lib/shortcuts";
import {
  placedDeptsLoaded,
  useActiveTerm,
  usePlanProblemsState,
  useTermCatalog,
  useTravel,
} from "~/state/hooks";
import { useWatchedSections } from "~/state/query/seat-watches";
import { useUi } from "~/state/ui-store";
import { RADIUS } from "~/ui/radius";
import { quietTooltips } from "~/ui/tooltip";
import { CalendarViewSwitch, DayAgenda, DayAgendaSkeleton } from "./agenda";
import { BlockTools } from "./block-tools";
import {
  BusyBlock,
  ClassBlock,
  Ghost,
  laneStyle,
  type NavProps,
  RemovedSlot,
  TravelPill,
} from "./entries";
import { moveFocus, NAV_KEYS, type NavItem, tabStop } from "./keyboard";
import {
  type Box,
  type CalendarModel,
  type ClassEntry,
  clearPillSpot,
  ghostLanesFor,
  ghostScrollDelta,
  MAX_GHOST_LANES,
  PILL_WIDTH,
  type Pill,
  type PillSpot,
  packDay,
  pillsWhileComparing,
  planHours,
  previewOrder,
  spreadPills,
  stepPreview,
  type Timed,
} from "./layout";
import {
  type BlockDraft,
  DraftOutline,
  daysBetween,
  NewBlockPopover,
  snapMinute,
} from "./new-block";
import { finishHints, OneHint, OneHintAnnouncer, useOneHint } from "./one-hint";
import {
  GenerateHint,
  GhostHint,
  PreviewHint,
  SearchHint,
  UntimedStrip,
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

export function Calendar() {
  const view = useCalendarModel();
  const { model, current } = view;
  // On the Search and Generate tabs, hovering a result shows it here: the
  // hint's row is there before the first hover, so no hover ever moves the
  // grid, and the day names stay in view (UX-REVIEW §4.2).
  const place = useScheduleView();
  const sidebarOpen = useUi((s) => s.sidebarOpen);
  // The hint waits for something to hover: Search's results, Generate's.
  // Before that it only takes the grid's top (the empty Search panel says
  // the same thing).
  const generateResults = useTabSearch("generate")?.view === "results";
  const { termId } = useActiveTerm();
  const search = useTermSearch(termId);
  const searching = search.query.trim() !== "" || isFiltering(search.filters);
  const previewing =
    sidebarOpen &&
    !place.drill &&
    ((place.tab === "search" && searching) ||
      (place.tab === "generate" && generateResults))
      ? place.tab
      : null;
  useGhostKeys(view);
  useClearStalePreview(model);
  const bottomInset = useDrawerInset();
  // A phone's day (./agenda): the default, and the only view when large
  // text leaves the week's five columns no room. A course's sections and a
  // previewed plan are drawn on the grid, so those show the week.
  const mobile = useIsMobile();
  const calendarView = useUi((s) => s.calendarView);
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
  const problems = usePlanProblemsState();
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
          walkPill: model.columns.some((c) => c.pills.length > 0),
          canvasBusy:
            view.previewing !== null ||
            model.ghost !== null ||
            previewing !== null,
        }
      : null,
  );

  // Loading: the view the plan will show, so a phone's day never paints
  // the week's grid first (a phone opens on Day unless Week was chosen).
  const phoneDay = mobile && (calendarView === "day" || !weekFits);
  // The day lists only what has loaded: until every placed section's
  // department is in, it would say "Nothing on Thursday." of a day that
  // has classes, so it keeps its skeleton.
  const classesLoaded =
    current !== null &&
    catalog !== undefined &&
    placedDeptsLoaded(current.plan, catalog);
  if (!model || !current || (phoneDay && !view.previewing && !classesLoaded))
    return phoneDay ? (
      <DayAgendaSkeleton weekFits={weekFits} />
    ) : (
      <WeekFrame
        days={WEEKDAYS}
        // The plan's own hours, as the loaded week fits them, so the hour
        // lines paint where they stay (review r11: 8am–5pm at 74px an
        // hour, then the plan's 8am–6pm at 67px).
        startMinute={hours.start}
        endMinute={hours.end}
        emptyLabel={EMPTY_WEEK}
        // The hint's room from the first paint, as the loaded week holds
        // it (review r9: the grid dropped 36px as the plan came in).
        holdOverlayRoom
      />
    );
  const empty = model.columns.every(
    (c) => c.entries.length === 0 && c.ghosts.length === 0,
  );
  // An empty plan's way in sits on the week it'll fill (./first-visit in
  // courses), until something's searched, previewed or added. A shared
  // plan can't be added to, so it gets none. Generate's own form is that
  // way in, so with it open the week stays clear for what it previews
  // (one "Generate plans" on the screen, not two).
  const onGenerate = sidebarOpen && !place.drill && place.tab === "generate";
  const firstVisit =
    empty &&
    current.plan.courses.length === 0 &&
    !current.readOnly &&
    !view.previewing &&
    previewing === null &&
    !onGenerate;
  // A phone's Day and Week are two ways to read classes: nothing to switch
  // between until there's one.
  const classOnWeek = model.columns.some((c) =>
    c.entryItems.some((e) => e.kind === "class"),
  );

  if (phoneDay && !firstVisit && !view.previewing && !model.ghost)
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <UntimedStrip sections={model.untimed} onOpen={openCourse} />
        <DayAgenda
          model={model}
          titleOf={(code) => catalog?.index.courses.get(code)?.title ?? null}
          registered={registered}
          watched={watched}
          weekFits={weekFits}
          bottomInset={bottomInset}
        />
      </div>
    );

  const ghostColor = model.ghost?.color ?? null;
  const hint = view.previewing ? (
    <PreviewHint label={view.previewing.label} planName={current.plan.name} />
  ) : model.ghost && ghostColor ? (
    <GhostHint
      ghost={model.ghost}
      interactive={view.ghostsFromOpenCourse}
      readOnly={current.readOnly}
      color={ghostColor}
    />
  ) : previewing === "search" ? (
    <SearchHint />
  ) : previewing === "generate" ? (
    <GenerateHint />
  ) : oneHint ? (
    <OneHint id={oneHint} />
  ) : null;

  return (
    <WeekFrame
      days={model.days}
      startMinute={model.startMinute}
      endMinute={model.endMinute}
      fitStartMinute={model.fitStartMinute}
      fitEndMinute={model.fitEndMinute}
      bottomInset={bottomInset}
      emptyLabel={empty ? EMPTY_WEEK : undefined}
      // Floating over the grid while there's something to say: no second
      // bar under the family bar (docs/decisions.md, "One bar at the top").
      overlay={hint ? <CanvasHint>{hint}</CanvasHint> : null}
      // Its room stays while there's nothing to say, so opening a course
      // never moves the week under the pointer.
      holdOverlayRoom
      center={firstVisit ? <FirstVisit plan={current.plan} /> : null}
      top={
        <>
          {mobile &&
          weekFits &&
          classOnWeek &&
          !view.previewing &&
          !model.ghost ? (
            <div className="flex justify-end px-3 pt-2 pb-1">
              <CalendarViewSwitch />
            </div>
          ) : null}
          <UntimedStrip sections={model.untimed} onOpen={openCourse} />
          <OneHintAnnouncer id={oneHint} />
        </>
      }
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
        />
      )}
    </WeekFrame>
  );
}

/**
 * The hours the week fits to before its model is built: the open plan's,
 * from its saved sections (`planHours`), else the hours this browser last
 * fitted (the frame snapshot, for a schedule not read yet or a shared
 * link's before its sections load), else 8am–5pm. Keeps the snapshot to
 * the open plan's (docs/RULES.md, L2).
 */
function useWeekHours(current: CalendarView["current"]): HourRange {
  const [remembered] = useState(() => readFrame().hours);
  const own = useMemo(
    () => (current ? planHours(current.plan, current.blocks) : null),
    [current],
  );
  const start = own?.start;
  const end = own?.end;
  useEffect(() => {
    if (start !== undefined && end !== undefined)
      rememberFrame({ hours: { start, end } });
  }, [start, end]);
  return (
    own ?? remembered ?? { start: MIN_CALENDAR_START, end: MIN_CALENDAR_END }
  );
}

/**
 * Whether the week's grid has room: about 22rem, five columns of codes. At
 * 200% text a phone has half that, and the day's agenda takes its place.
 */
function useWeekFits(): boolean {
  return useViewportFitsRem(22);
}

/**
 * On a phone, how much of the calendar the drawer covers beyond its peek
 * (the calendar's own bottom padding). The grid gets that much room below
 * it, so anything under the drawer at half can scroll into view.
 */
function useDrawerInset(): number {
  const mobile = useIsMobile();
  const snap = useUi((s) => s.drawerSnap);
  if (!mobile || snap !== "half" || typeof window === "undefined") return 0;
  return Math.max(0, snapHeights(window.innerHeight).half - peekHeight());
}

/**
 * The part of the screen where the calendar can be seen: under its day
 * names and the hint floating over the grid, above a phone's drawer.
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
    top: Math.max(box.top + DAY_HEADER_HEIGHT, hint ? hint.bottom : 0),
    bottom: Math.min(box.bottom, window.innerHeight - drawerCover),
  };
}

/**
 * Scrolls the calendar, smoothly and only if needed, so one of the items
 * `pick` returns is in view: the first one when none is. On a phone the
 * drawer at half covers the calendar's lower part, where a 12:30 class sits.
 */
function scrollIntoBand(
  grid: HTMLDivElement | null,
  pick: (column: CalendarModel["columns"][number]) => readonly Timed[],
  { model, layout }: { model: CalendarModel; layout: CalendarLayout },
  drawerCover: number,
  whole = false,
): void {
  const scroller = grid?.closest<HTMLElement>("[data-calendar-scroll]");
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
    { whole },
  );
  if (delta === 0) return;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  scroller.scrollBy({ top: delta, behavior: still ? "auto" : "smooth" });
}

/**
 * When a course's sections start showing (opened, or hovered in search),
 * brings them into view; and when the open course's section in the plan is
 * added or switched, brings that into view (QA S13: on a phone, a section
 * added at 1pm landed under the drawer, out of sight).
 */
function useScrollToGhosts(
  grid: RefObject<HTMLDivElement | null>,
  model: CalendarModel,
  layout: CalendarLayout,
) {
  const mobile = useIsMobile();
  const snap = useUi((s) => s.drawerSnap);
  const ghostCourse = model.ghost?.courseCode ?? null;
  const latest = useRef({ model, layout });
  latest.current = { model, layout };
  const cover = () =>
    mobile && typeof window !== "undefined"
      ? snapHeights(window.innerHeight, {
          tabBar: tabBarHeight(),
          topBar: topBarHeight(),
          peek: peekHeight(),
        })[snap]
      : 0;
  // A phone's drawer at full covers the whole calendar: nothing to bring
  // into view until it comes down (a course opened from Search's page
  // lowers it to half, and this runs again then).
  const hidden = mobile && snap === "full";
  // biome-ignore lint/correctness/useExhaustiveDependencies: `cover` reads mobile and snap, listed
  useEffect(() => {
    if (!ghostCourse || hidden) return;
    const frame = requestAnimationFrame(() =>
      scrollIntoBand(
        grid.current,
        (c) => c.ghostItems,
        latest.current,
        cover(),
      ),
    );
    return () => cancelAnimationFrame(frame);
  }, [ghostCourse, grid, mobile, snap, hidden]);

  const placedKey =
    ghostCourse && model.ghost?.placedCode
      ? `${ghostCourse}-${model.ghost.placedCode}`
      : null;
  const shown = useRef<{ course: string | null; placed: string | null }>({
    course: null,
    placed: null,
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: `cover` reads mobile and snap, listed
  useEffect(() => {
    const before = shown.current;
    shown.current = { course: ghostCourse, placed: placedKey };
    // Only a change while the course stays open: opening it is the ghosts'.
    if (!placedKey || before.course !== ghostCourse || hidden) return;
    if (before.placed === placedKey) return;
    const frame = requestAnimationFrame(() =>
      scrollIntoBand(
        grid.current,
        (c) =>
          c.entryItems.filter(
            (e) => e.kind === "class" && e.sectionKey === placedKey,
          ),
        latest.current,
        cover(),
        true,
      ),
    );
    return () => cancelAnimationFrame(frame);
  }, [ghostCourse, placedKey, grid, mobile, snap, hidden]);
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

/**
 * Halfway through a short gap, as in the prototype; just under the earlier
 * class in a long one, so the pill reads as leaving that class rather than
 * floating mid-afternoon.
 */
function pillTop(pill: Pill, layout: CalendarLayout): number {
  const from = layout.yOf(pill.connection.from.time);
  return Math.min(layout.yOf(pill.at), from + 14);
}

function placePills(
  pills: readonly Pill[],
  layout: CalendarLayout,
  colWidth: number,
) {
  const spots = spreadPills(
    pills.map((pill) => pillTop(pill, layout)),
    colWidth,
  );
  return pills.map((pill, i) => ({
    pill,
    top: spots[i]?.top ?? 0,
    x: spots[i]?.x ?? 0.5,
  }));
}

interface DragState {
  fromCol: number;
  toCol: number;
  anchor: number;
  current: number;
}

function Grid({
  model,
  layout,
  readOnly,
  changed,
  seats,
  watched,
  registered,
}: {
  model: CalendarModel;
  layout: CalendarLayout;
  readOnly: boolean;
  /** Sections of a previewed plan that differ from the open plan. */
  changed: ReadonlySet<string> | null;
  seats: SeatsMap | null;
  /** Sections with a seat watch on ("Watching"). */
  watched: ReadonlySet<string>;
  /** Sections the plan has marked Registered. */
  registered: ReadonlySet<string>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const stackTop = useScheduleView().drill;
  const openCode = stackTop?.kind === "course" ? stackTop.courseCode : null;
  const { travel } = useTravel();
  const [drag, setDrag] = useState<DragState | null>(null);
  const [pending, setPending] = useState<BlockDraft | null>(null);
  const [hint, setHint] = useState<{ x: number; y: number } | null>(null);
  const hintTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const hintRef = useRef<HTMLDivElement>(null);
  // The drag hint covers no class or block: of the four corners around the
  // pointer, the first where it lands clear of every item on the grid, or
  // none at all (review round 6: it sat over an event card).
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
    const measure = () => setWidth(el.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useEffect(() => () => clearTimeout(hintTimer.current), []);
  useScrollToGhosts(ref, model, layout);
  // Where each travel pill is drawn so it covers no block's words
  // (docs/RULES.md, T9): measured from the words as drawn, after layout.
  const [pillSpots, setPillSpots] = useState<Record<string, PillSpot>>({});
  const pillWidths = useRef(new Map<string, number>());
  const [fontsTick, setFontsTick] = useState(0);
  useEffect(() => {
    let live = true;
    void document.fonts?.ready.then(() => {
      if (live) setFontsTick((t) => t + 1);
    });
    return () => {
      live = false;
    };
  }, []);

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
  const browsing = stackTop?.kind === "course";
  const canDrag = !readOnly && !pending && !browsing;

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    // Touch scrolls the calendar; on phones, blocks come from the Blocks tab.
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
  const placed = columns.map((column, col) => ({
    column,
    col,
    pills: placePills(
      pillsWhileComparing(column.pills, ghostCourse),
      layout,
      colWidth,
    ),
  }));
  const days = placed.map((day) => ({
    ...day,
    pills: day.pills.flatMap((p) => {
      const key = `${day.column.day}:${p.pill.key}`;
      const spot = pillSpots[key];
      if (spot === "hidden") return [];
      return [
        {
          ...p,
          spotKey: key,
          top: p.top + (spot?.dy ?? 0),
          dx: spot?.dx ?? 0,
          compact: spot?.compact ?? false,
        },
      ];
    }),
  }));
  // No pill covers a block's words (review round 12: in narrow columns the
  // pills between back-to-back classes hid "351", "400" and MATH240's
  // code). Every render: the words move with the blocks, and a spot that
  // doesn't change sets nothing.
  useLayoutEffect(() => {
    const grid = ref.current;
    if (!grid) return;
    for (const el of grid.querySelectorAll<HTMLElement>(
      "[data-pill-key]:not([data-compact])",
    )) {
      const drawn = el.firstElementChild;
      const key = el.dataset.pillKey;
      if (key && drawn instanceof HTMLElement && drawn.offsetWidth > 0)
        pillWidths.current.set(key, drawn.offsetWidth);
    }
    const next: Record<string, PillSpot> = {};
    for (const { column, pills } of placed) {
      if (pills.length === 0) continue;
      const col = grid.querySelector<HTMLElement>(`[data-day="${column.day}"]`);
      if (!col) continue;
      const c = col.getBoundingClientRect();
      // Not laid out yet (or no layout at all, as in jsdom): left as placed.
      if (c.width <= 0 || c.height <= 0) continue;
      const words: Box[] = [];
      const walker = document.createTreeWalker(col, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const parent = n.parentElement;
        if (
          !n.textContent?.trim() ||
          !parent ||
          parent.closest("[data-verdict], .sr-only")
        )
          continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        for (const r of range.getClientRects())
          if (r.width > 0 && r.height > 0)
            words.push({
              left: r.left - c.left,
              right: r.right - c.left,
              top: r.top - c.top,
              bottom: r.bottom - c.top,
            });
      }
      const order = [...pills].sort((a, b) => a.top - b.top);
      for (const { pill, top, x } of order) {
        const key = `${column.day}:${pill.key}`;
        const width = pillWidths.current.get(key) ?? PILL_WIDTH;
        const spot = clearPillSpot({ cx: x * c.width, cy: top, width }, words, {
          width: c.width,
          height: c.height,
        });
        next[key] = spot;
        if (spot === "hidden") continue;
        const w = spot.compact ? 20 : width;
        const cx = x * c.width + spot.dx;
        // The next pill keeps clear of this one too.
        words.push({
          left: cx - w / 2,
          right: cx + w / 2,
          top: top + spot.dy - 10,
          bottom: top + spot.dy + 10,
        });
      }
    }
    setPillSpots((current) =>
      JSON.stringify(current) === JSON.stringify(next) ? current : next,
    );
  });
  // The fonts' arrival moves the words: it renders again, and that measures.
  void fontsTick;
  const navItems: NavItem[] = days.flatMap(({ column, col, pills }) => [
    ...column.entries.map((e) => ({
      key: `c:${e.key}`,
      col,
      start: e.start,
      lane: e.lane,
    })),
    ...column.ghosts
      .filter((g) => !g.overlay)
      .map((g) => ({ key: `g:${g.key}`, col, start: g.start, lane: g.lane })),
    ...pills.map(({ pill }) => ({
      key: `p:${column.day}:${pill.key}`,
      col,
      start: pill.at,
    })),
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
      <p id={KEYS_ID} className="sr-only">
        Arrow keys move around the calendar: left and right change the day, up
        and down go through the day. To block off time, use the Blocks tab.
      </p>
      {days.map(({ column, pills }) => {
        // Reading order is time order, so a screen reader hears "STAT400,
        // 8 min walk, CMSC351" the way the day goes.
        const things: { start: number; lane: number; node: ReactNode }[] = [];
        for (const entry of column.entries) {
          const style = laneStyle(entry, layout.yOf);
          const height = layout.yOf(entry.end) - layout.yOf(entry.start);
          const width = colWidth > 0 ? colWidth / entry.lanes - 4 : null;
          things.push({
            start: entry.start,
            lane: entry.lane,
            node:
              entry.kind === "block" ? (
                <BusyBlock
                  key={entry.key}
                  entry={entry}
                  height={height}
                  dimmed={ghostCourse !== null}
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
                  dimmed={
                    ghostCourse !== null && entry.courseCode !== ghostCourse
                  }
                  selected={ghostCourse === entry.courseCode}
                  changed={changed?.has(entry.sectionKey) ?? false}
                  watching={watched.has(entry.sectionKey)}
                  registered={registered.has(entry.sectionKey)}
                  open={openCode === entry.courseCode}
                  onOpen={() => openCourse(entry.courseCode)}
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
                    dimmed={
                      ghostCourse !== null && entry.courseCode !== ghostCourse
                    }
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
                            if (openCode !== entry.courseCode)
                              openCourse(entry.courseCode);
                          }
                    }
                    style={style}
                    width={width}
                    nav={nav(`c:${entry.key}`)}
                  />
                </CourseContextMenu>
              ),
          });
        }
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
        for (const { pill, top, x, dx, compact, spotKey } of pills)
          things.push({
            start: pill.at,
            lane: 0,
            node: (
              <TravelPill
                key={pill.key}
                pill={pill}
                top={top}
                x={x}
                dx={dx}
                compact={compact}
                spotKey={spotKey}
                travel={travel}
                selected={
                  stackTop?.kind === "connection" &&
                  stackTop.connectionId === pill.connection.id
                }
                onOpen={openConnection}
                onIntent={preloadConnection}
                nav={nav(`p:${column.day}:${pill.key}`)}
              />
            ),
          });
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
          onSections={() => openCourse(tools.courseCode)}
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
          {/* The keyboard's way in is the Blocks tab (WCAG 2.5.7). Words
              alone: a bare "5" said nothing of what it was. */}
          Drag to block off time, or add one in Blocks
        </div>
      ) : null}
    </div>
  );
}

/** The calendar's keys, described to a screen reader as focus first arrives. */
const KEYS_ID = "calendar-keys";
