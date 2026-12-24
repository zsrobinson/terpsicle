import { cn } from "cn";
import { Bookmark, ChevronDown } from "lucide-react";
import {
  memo,
  type ReactNode,
  type RefObject,
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { PanelHeader, PanelNote, PanelSearchHeader } from "~/components/panel";
import { COURSE_PALETTE } from "~/core/color";
import type { FitContext } from "~/core/fit";
import {
  NOT_OFFERED_LIMIT,
  type NotOfferedMatch,
} from "~/core/history/offered";
import {
  type Course,
  type CourseColor,
  type DeptCode,
  GEN_ED_LABELS,
  type GenEdCode,
  type TermId,
} from "~/core/schema";
// Not the ~/core/search barrel: it carries the text index, which loads
// on its own (~/state/search-engine).
import {
  isFiltering,
  NO_FILTERS,
  type SearchFilters,
} from "~/core/search/filters";
import { genEdNamed } from "~/core/search/gen-ed-names";
import {
  bestInstructorRating,
  openSeatTotal,
  ratedDepartments,
  type SearchSort,
} from "~/core/search/sort";
import {
  resultFitWords,
  resultSummary,
  sectionCountWords,
} from "~/core/search/summary";
import { withFilterToken } from "~/core/search/tokens";
import { hasSetTimes } from "~/core/time";
import { dotStyle } from "~/features/calendar/tint";
import { FitProblem } from "~/features/course-details/fit-problem";
import { openCourse } from "~/features/courses/actions";
import { useCatalogFailure } from "~/features/schedule/catalog-error";
import { useFocusRequest } from "~/features/schedule/focus-request";
import { useEasternLabel } from "~/hooks/use-eastern-label";
import { track } from "~/lib/analytics";
import { rowsInView, rowTops } from "~/lib/row-window";
import { savesData } from "~/lib/saves-data";
import { searchKeyWords } from "~/lib/shortcuts";
import { useLoadedPlanetTerp } from "~/state/data-hooks";
import {
  useActiveTerm,
  useCurrentPlan,
  useFitContext,
  useTermCatalog,
} from "~/state/hooks";
import { useUi } from "~/state/ui-store";
import {
  ActionMenu,
  ActionMenuRadioGroup,
  ActionMenuRadioItem,
  usePhoneMenus,
} from "~/ui/action-menu";
import { Button, buttonVariants } from "~/ui/button";
import {
  COURSE_SEARCH_TIP,
  CourseResultRow,
  CourseSearchField,
  SaidAloud,
  SEARCH_EMPTY_PLACE,
} from "~/ui/course-search";
import { EmptyState } from "~/ui/empty-state";
import {
  FilterChips,
  type FilterName,
  filterWords,
  TOKEN_CHIP,
} from "~/ui/filter-chips";
import { ROW_GAP_PX, RowList } from "~/ui/list-row";
import { PHRASE_LINE_PX, PhraseLine } from "~/ui/phrase-line";
import { pointerMoved } from "~/ui/pointer";
import { RADIUS } from "~/ui/radius";
import { RowSkeleton, Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import { useTermSearch } from "./search-store";
import {
  endFilterVisit,
  pickFilters,
  pickSort,
  typeQuery,
  useSearchFromUrl,
} from "./search-url";
import { useCourseResults, useSearchInfo } from "./use-course-search";
import { useNotOffered } from "./use-not-offered";

// The Search tab (SPEC §3.5): a box, one line of filters, and a list of
// courses (never sections). Hovering a result shows its sections on the
// calendar; clicking opens its details. The box and rows are the kit's
// course search (~/ui/course-search), the same as Plan's and Generate's.

/**
 * A result row's height with its title on one line, and the least any row
 * takes. A longer title wraps, whole, so the windowed list measures each
 * row it draws (`~/lib/row-window`).
 */
export const ROW_HEIGHT = 54;
const OVERSCAN = 6;

export function SearchPanel() {
  const { termId } = useActiveTerm();
  useSearchFromUrl(termId);
  const asked = useTermSearch(termId);
  const { query, filters } = asked;
  // The box and the chips answer at once; the list follows in a render the
  // next key interrupts, so a letter never waits for its results. Another
  // term's search is another list: nothing of the last one shows over it.
  const latest = useMemo(() => ({ termId, asked }), [termId, asked]);
  const behind = useDeferredValue(latest);
  const shown = behind.termId === termId ? behind.asked : asked;
  const { sort } = shown;
  const setQuery = typeQuery;
  const setFilters = pickFilters;
  const results = useCourseResults(termId, shown.query, shown.filters, sort);
  const info = useSearchInfo(termId);
  // Open seats can't narrow anything without the counts, so it passes every
  // course, and the line over the results says why.
  const uncounted = !useSeatsLoaded(termId);
  const inputRef = useFocusRequest("search");
  const [active, setActive] = useState(-1);
  // While a filter's menu is open, the results bar keeps the height and lines
  // it had as the menu opened, so the list under it never moves as the picks
  // narrow it.
  const barRef = useRef<HTMLDivElement>(null);
  const [heldBar, setHeldBar] = useState<{
    height: number;
    lines: number;
  } | null>(null);
  // The menu that's open, whether a pick in it pushed an entry yet, and the
  // filters it opened on: all of a visit's picks are one step for Back, and a
  // visit that ends where it began leaves none (./search-url).
  const visit = useRef<{
    at: "none" | "open" | "picked";
    began: SearchFilters;
  }>({ at: "none", began: filters });
  const [ended, setEnded] = useState<SearchFilters | null>(null);
  useEffect(() => {
    if (!ended || !termId) return;
    endFilterVisit(termId, ended);
    setEnded(null);
  }, [ended, termId]);
  const holdBar = (open: boolean) => {
    if (!open && visit.current.at === "picked") setEnded(visit.current.began);
    visit.current = { at: open ? "open" : "none", began: filters };
    const bar = barRef.current;
    const line = bar?.querySelector<HTMLElement>("[data-phrase-line]");
    setHeldBar(
      open && bar && line
        ? {
            height: bar.getBoundingClientRect().height,
            lines: Math.max(
              1,
              Math.round(line.getBoundingClientRect().height / PHRASE_LINE_PX),
            ),
          }
        : null,
    );
  };
  const courses = results.status === "ready" ? results.courses : NO_COURSES;
  // Courses the term doesn't have, greyed after its own (./use-not-offered).
  // Their file is asked for as the box takes focus. Until it's here, the line
  // over the list keeps the room their count could take, so the list never
  // moves down for it.
  const [soon, setSoon] = useState(false);
  const { courses: notOffered, pending: moreToCome } = useNotOffered(
    termId,
    shown.query,
    shown.filters,
    soon,
  );
  // A pick is a new list: with none of theirs in it, it keeps no line for them.
  const [roomFor, setRoomFor] = useState<typeof shown | null>(null);
  const sameList =
    roomFor?.query === shown.query && roomFor.filters === shown.filters;
  if (moreToCome && !sameList) setRoomFor(shown);
  const rowCount = courses.length + notOffered.length;
  // "No courses" waits for them too, rather than be taken back.
  const waiting =
    results.status === "loading" || (rowCount === 0 && moreToCome);

  // With few rows' room (`few-rows`), a new query's list starts with its
  // first row under the field, the filters and the count scrolled away
  // above it: a pull down brings them back. With room, they're pinned, and
  // the list stays where it was.
  const roomRef = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const listed = results.status !== "idle" && !waiting && rowCount > 0;
  // Until the person moves the list themselves: a query typed, or one that
  // came with the address and the drawer raised after.
  const handled = useRef(false);
  const toFirstRow = useCallback(() => {
    const room = roomRef.current;
    const list = room?.querySelector<HTMLElement>("[role='listbox']");
    if (handled.current || !room || !list || pinnedHeight(room) > 0) return;
    if (room.scrollTop < list.offsetTop) room.scrollTop = list.offsetTop;
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: on a new query's first list only
  useLayoutEffect(() => {
    handled.current = false;
    if (listed) toFirstRow();
  }, [shown.query, listed]);
  // The room changes as the drawer moves: raised all the way, it's where
  // nothing is pinned. Its snap can land after its height does.
  const drawerSnap = useUi((s) => s.drawerSnap);
  // biome-ignore lint/correctness/useExhaustiveDependencies: on each snap
  useEffect(() => {
    const frame = requestAnimationFrame(toFirstRow);
    return () => cancelAnimationFrame(frame);
  }, [drawerSnap, toFirstRow]);
  useEffect(() => {
    const room = roomRef.current;
    if (!room || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(toFirstRow);
    observer.observe(room);
    return () => observer.disconnect();
  }, [toFirstRow]);
  const handle = () => {
    handled.current = true;
  };

  // No catalog, and none saved: nothing's coming, so nothing shimmers.
  const failed = useCatalogFailure() !== null;

  useSearchAnalytics(shown.query, shown.filters, results);
  // A new query starts the keyboard cursor over.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on these inputs only
  useEffect(() => setActive(-1), [query, filters, asked.sort, termId]);
  // The same search, listed again (a seat poll, Testudo's changes): the cursor
  // stays on its course, not its place, so Enter opens what's marked.
  const rows = useMemo(
    () => [...courses, ...notOffered].map((c) => c.code),
    [courses, notOffered],
  );
  const lastRows = useRef(rows);
  useLayoutEffect(() => {
    const marked = lastRows.current[active];
    lastRows.current = rows;
    if (marked !== undefined) setActive(rows.indexOf(marked));
  }, [rows, active]);
  // What the week's hint needs to know: there's a result to point at.
  const hoverable = courses.length > 0;
  useEffect(() => {
    useUi.getState().setSearchHoverable(hoverable);
    return () => useUi.getState().setSearchHoverable(false);
  }, [hoverable]);
  // The hovered result's ghosts shouldn't outlive the panel being on screen.
  useEffect(() => () => useUi.getState().setHoverCourse(null), []);
  // Nor the result: typing narrows the list under a resting pointer, and the
  // row it was over is gone without a pointerleave.
  useEffect(() => {
    const { hoverCourse, setHoverCourse } = useUi.getState();
    if (hoverCourse && !courses.some((c) => c.code === hoverCourse))
      setHoverCourse(null);
  }, [courses]);

  const open = useCallback(
    (index: number) => {
      const course = courses[index] ?? notOffered[index - courses.length];
      if (!course) return;
      useUi.getState().setHoverCourse(null);
      track("search_result_opened", { position: index });
      openCourse(course.code);
    },
    [courses, notOffered],
  );

  if (!termId && failed)
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <PanelHeader tool title="Search" />
        <PanelNote>{NO_CATALOG}</PanelNote>
      </div>
    );
  if (!termId)
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <PanelSearchHeader title="Search">
          <Skeleton className="h-9 w-full md:h-8" />
        </PanelSearchHeader>
        <div className="shrink-0 px-4 pt-3 pb-1 max-md:pt-2 max-md:pb-0">
          <Skeleton className="h-7 w-3/5" />
        </div>
        <ResultsSkeleton />
      </div>
    );

  const changeFilters = (
    next: SearchFilters,
    filter: FilterName | null,
    via: "chip" | "typed",
  ) => {
    if (filter) track("search_filter_changed", { filter, via });
    const wrote = setFilters(termId, next, {
      more: visit.current.at === "picked",
    });
    if (wrote && visit.current.at === "open") visit.current.at = "picked";
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ResultCount
        count={
          results.status === "ready" && rowCount > 0 ? courses.length : null
        }
        notOffered={notOffered.length}
      />
      <PanelSearchHeader title="Search">
        <CourseSearchField
          size="band"
          inputRef={inputRef}
          query={query}
          onQueryChange={(next) => setQuery(termId, next)}
          tokens={
            info
              ? {
                  info,
                  filters,
                  onFiltersChange: (next, kind) =>
                    changeFilters(
                      next,
                      kind ? TOKEN_CHIP[kind] : null,
                      "typed",
                    ),
                }
              : undefined
          }
          count={rowCount}
          pending={shown !== asked || waiting}
          active={active}
          onActiveChange={(next) => {
            setActive(next);
            useUi.getState().setHoverCourse(courses[next]?.code ?? null);
          }}
          onPick={open}
          combobox={{
            listId: "search-results-list",
            optionId: (i) => `search-result-${i}`,
          }}
          placeholder="Course, title, instructor or GenEd"
          tooltip={COURSE_SEARCH_TIP.withInstructors}
          shortcut={{
            key: "/",
            label: "Jump to search from anywhere",
            field: searchKeyWords(),
          }}
          onFocus={() => setSoon(!savesData())}
          onBlur={() => useUi.getState().setHoverCourse(null)}
        />
      </PanelSearchHeader>
      {/*
       * Under the field, one scroller (`#search-results`): the filters and the
       * count pinned at its top, the list under them. With less than about two
       * rows' room here (`few-rows`: a small phone at 200% text, or one on its
       * side) nothing is pinned, and a query's list starts under the field
       * until the person scrolls.
       */}
      <div
        ref={roomRef}
        id="search-results"
        className="scroll-thin relative flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-y-contain [container:results/size]"
        onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 0)}
        onPointerDown={handle}
        onTouchStart={handle}
        onWheel={handle}
      >
        <div
          data-results-head=""
          className="@container/head sticky top-0 z-10 shrink-0 bg-bg few-rows:static"
        >
          <div className="@container px-4 pt-3 pb-1 max-md:pt-2 max-md:pb-0">
            <FilterChips
              filters={filters}
              show={CHIPS}
              more={MORE}
              onChange={(next, name) => changeFilters(next, name, "chip")}
              onMenuOpenChange={holdBar}
              found={results.status === "ready" ? courses.length : null}
            />
          </div>
          {listed ? (
            <div
              ref={barRef}
              data-testid="results-bar"
              // Scrolled, the rows go under the results line at a divider: a
              // row cut at the edge reads as under it, not as a stray
              // half-line.
              data-scrolled={scrolled || undefined}
              // Too narrow for the count beside Sort (large text on a small
              // phone), the count has a line of its own: no word cut.
              className="flex min-h-8 items-start gap-x-1 border-transparent border-b px-4 py-1 text-muted text-xs data-scrolled:border-hairline @max-[16rem]/head:flex-wrap"
              style={heldBar ? { minHeight: heldBar.height } : undefined}
            >
              <span
                data-testid="result-count"
                className="tnum min-w-0 flex-1 overflow-hidden py-1.5 max-md:mt-1 @max-[16rem]/head:basis-full"
              >
                <PhraseLine
                  phrases={[
                    ...resultWords(courses.length, notOffered.length),
                    ...filterWords(shown.filters, MORE),
                    ...(uncounted && shown.filters.openSeats
                      ? ["Seat counts haven't loaded"]
                      : []),
                  ]}
                  lines={heldBar?.lines}
                  room={
                    sameList && notOffered.length === 0
                      ? notOfferedWords(NOT_OFFERED_LIMIT)
                      : undefined
                  }
                />
              </span>
              {isFiltering(shown.filters) ? (
                <WithTooltip label="Turn every filter off">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-muted"
                    aria-label="Clear filters"
                    onClick={() => setFilters(termId, NO_FILTERS)}
                  >
                    Clear
                  </Button>
                </WithTooltip>
              ) : null}
              <SortMenu
                termId={termId}
                sort={sort}
                courses={courses}
                onSort={(next) => {
                  track("search_sorted", { sort: next });
                  pickSort(termId, next);
                }}
              />
            </div>
          ) : null}
        </div>
        {results.status === "idle" ? (
          <EmptyState
            headingLevel={3}
            className={SEARCH_EMPTY_PLACE}
            title="Find a course"
            line={
              <>
                Type a code, title or instructor. Codes like{" "}
                <span className="ident">CMSC4XX</span>,{" "}
                <span className="ident">DSNS</span> and{" "}
                <span className="ident">3cr</span> work too.
              </>
            }
          />
        ) : waiting && failed ? (
          <PanelNote>{NO_CATALOG}</PanelNote>
        ) : waiting ? (
          <ResultsSkeleton />
        ) : rowCount === 0 ? (
          <NoResults
            query={shown.query}
            filters={shown.filters}
            uncounted={uncounted}
            onClearFilter={(next) => setFilters(termId, next)}
            onGenEd={(code) => {
              setQuery(termId, "");
              changeFilters(
                withFilterToken(filters, { kind: "gen-ed", code }),
                "gen-eds",
                "typed",
              );
            }}
          />
        ) : (
          <ResultList
            scroller={roomRef}
            courses={courses}
            notOffered={notOffered}
            sort={sort}
            active={active}
            onOpen={open}
            onHover={setActive}
          />
        )}
      </div>
    </div>
  );
}

/**
 * Where the results' scroller ends what it pins at its top: rows above it
 * are under the filters and the count. 0 under `few-rows`, where nothing is
 * pinned.
 */
function pinnedHeight(scroller: HTMLElement): number {
  const head = scroller.querySelector<HTMLElement>("[data-results-head]");
  if (!head || getComputedStyle(head).position !== "sticky") return 0;
  return head.offsetHeight;
}

/** The filters with a chip of their own, and those in the one menu after them. */
const CHIPS: readonly FilterName[] = ["fits", "gen-eds"];
const MORE: readonly FilterName[] = ["open-seats", "credits", "level"];

/**
 * The line over the results: how many, how many more aren't offered this
 * term, then what the Filters menu is narrowing to (the chips say the rest).
 */
export function resultWords(count: number, notOffered: number): string[] {
  return [
    `${count} ${count === 1 ? "course" : "courses"}`,
    ...(notOffered > 0 ? [notOfferedWords(notOffered)] : []),
  ];
}

const notOfferedWords = (count: number) => `${count} not offered this term`;

const SORT_NAMES: Record<SearchSort, string> = {
  relevance: "Best match",
  code: "Course code",
  rating: "Instructor rating",
  seats: "Open seats",
};

/** Ratings by department, from whatever PlanetTerp files are loaded. */
function usePlanetTerp() {
  const loaded = useLoadedPlanetTerp();
  return useMemo(() => (dept: DeptCode) => loaded.get(dept), [loaded]);
}

/** The term's seat counts are in: they load apart from its courses. */
function useSeatsLoaded(termId: TermId | null): boolean {
  return useTermCatalog(termId)?.seats != null;
}

/**
 * The results' order. Only data already here: the seats file, and ratings for
 * departments whose PlanetTerp file is loaded (it loads when you open one of
 * their courses). Each option says in words when it's missing some, since a
 * phone can't hover.
 */
function SortMenu({
  termId,
  sort,
  courses,
  onSort,
}: {
  termId: TermId;
  sort: SearchSort;
  courses: readonly Course[];
  onSort: (sort: SearchSort) => void;
}) {
  const planetTerp = usePlanetTerp();
  const seatsLoaded = useSeatsLoaded(termId);
  const rated = ratedDepartments(courses, planetTerp);
  const ratingHint =
    rated.total === 0 || rated.loaded === rated.total
      ? null
      : rated.loaded === 0
        ? "Ratings load as you open courses"
        : `Ratings for ${rated.loaded} of ${rated.total} departments so far`;
  const phone = usePhoneMenus();
  const hints: Record<SearchSort, string | null> = {
    relevance: null,
    code: null,
    rating: ratingHint,
    seats: seatsLoaded ? null : "Seats are still loading",
  };
  return (
    <ActionMenu
      title="Sort by"
      tooltip="Sort the results"
      align="end"
      className="w-64"
      trigger={
        <button
          type="button"
          aria-label={`Sort: ${SORT_NAMES[sort]}`}
          className={cn(
            buttonVariants({ variant: "ghost", size: "sm" }),
            // Its chevron ends on the panel's edge.
            "-mr-2 whitespace-nowrap px-2 text-muted",
          )}
        >
          {SORT_NAMES[sort]}
          <ChevronDown aria-hidden="true" />
        </button>
      }
    >
      <ActionMenuRadioGroup
        // A phone's sheet is headed by the title already.
        label={phone ? undefined : "Sort by"}
        value={sort}
        onValueChange={(v) => onSort(v as SearchSort)}
      >
        {(Object.keys(SORT_NAMES) as SearchSort[]).map((s) => (
          <ActionMenuRadioItem key={s} value={s} hint={hints[s] ?? undefined}>
            {SORT_NAMES[s]}
          </ActionMenuRadioItem>
        ))}
      </ActionMenuRadioGroup>
    </ActionMenu>
  );
}
const NO_COURSES: readonly Course[] = [];

/**
 * "12 courses", said politely once typing settles, for screen readers (no
 * results has its own message). Always mounted, so the live region exists
 * before its text changes.
 */
function ResultCount({
  count,
  notOffered,
}: {
  count: number | null;
  /** The greyed rows after them: said too, or "0 courses" hides them. */
  notOffered: number;
}) {
  const [said, setSaid] = useState("");
  useEffect(() => {
    const text =
      count === null
        ? ""
        : `${count} ${count === 1 ? "course" : "courses"}${notOffered > 0 ? `, ${notOffered} not offered this term` : ""}`;
    const timer = setTimeout(() => setSaid(text), 600);
    return () => clearTimeout(timer);
  }, [count, notOffered]);
  return <SaidAloud>{said}</SaidAloud>;
}

/** `search_performed` once typing settles; the query's length only. */
function useSearchAnalytics(
  query: string,
  filters: SearchFilters,
  results: ReturnType<typeof useCourseResults>,
) {
  const count = results.status === "ready" ? results.courses.length : null;
  useEffect(() => {
    if (count === null) return;
    const timer = setTimeout(
      () =>
        track("search_performed", {
          queryLength: query.trim().length,
          results: count,
          filtered: isFiltering(filters),
        }),
      800,
    );
    return () => clearTimeout(timer);
  }, [query, filters, count]);
}

/** Memoized: typing renders the box over it, and it waits for its own results. */
const ResultList = memo(function ResultList({
  scroller,
  courses,
  notOffered,
  sort,
  active,
  onOpen,
  onHover,
}: {
  /** What scrolls the list: the results' one scroller, with the filters. */
  scroller: RefObject<HTMLDivElement | null>;
  courses: readonly Course[];
  /** After the term's own, greyed: courses it doesn't have. */
  notOffered: readonly NotOfferedMatch[];
  sort: SearchSort;
  active: number;
  onOpen: (index: number) => void;
  onHover: (index: number) => void;
}) {
  const fit = useFitContext();
  const current = useCurrentPlan();
  const plan = current?.plan;
  const planetTerp = usePlanetTerp();
  const seats = useTermCatalog(useActiveTerm().termId)?.seats?.seats ?? null;
  /** Sorted by rating or seats, each row says its number. */
  const sortNote = (course: Course): ReactNode => {
    if (sort === "rating") {
      const rating = bestInstructorRating(course, planetTerp);
      return rating === null ? null : `★ ${rating.toFixed(1)}`;
    }
    if (sort === "seats") {
      const open = openSeatTotal(course, seats);
      return open === null ? null : `${open} open`;
    }
    return null;
  };
  // Placed or bookmarked, by course: what each result's trail says.
  const colors = current?.colors;
  const inPlan = useMemo(
    () =>
      new Map(
        plan?.courses.map((c) => [
          c.courseCode,
          c.sectionCode === null
            ? ("bookmarked" as const)
            : ("placed" as const),
        ]) ?? [],
      ),
    [plan],
  );
  const ref = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ top: 0, height: 800 });
  const setHoverCourse = useUi((s) => s.setHoverCourse);
  // Each row's height once it's been drawn, by its key, at the list's
  // width: a title wraps to as many lines as it needs. A row not yet drawn
  // counts one line's.
  const keys = useMemo(
    () => [
      ...courses.map((c) => c.code),
      ...notOffered.map((m) => notOfferedKey(m.code)),
    ],
    [courses, notOffered],
  );
  const [measured, setMeasured] = useState<{
    width: number;
    heights: ReadonlyMap<string, number>;
  }>(() => ({ width: 0, heights: new Map() }));
  const tops = useMemo(
    () =>
      rowTops(
        keys.map((k) => measured.heights.get(k) ?? ROW_HEIGHT),
        ROW_GAP_PX,
      ),
    [keys, measured],
  );
  // Where the list is in its scroller, and so how much of it is in view.
  const viewOf = (room: HTMLElement, list: HTMLElement) => ({
    top: Math.max(0, room.scrollTop - list.offsetTop),
    height: room.clientHeight || 800,
  });
  // Rows above the view that turned out taller or shorter: the list scrolls
  // by as much, so what's in view stays where it was.
  const shift = useRef(0);
  useLayoutEffect(() => {
    const el = ref.current;
    const room = scroller.current;
    if (!el || !room) return;
    if (shift.current !== 0) {
      room.scrollTop += shift.current;
      shift.current = 0;
    }
    const width = el.clientWidth;
    const fresh = width !== measured.width;
    const heights = new Map(fresh ? [] : measured.heights);
    let changed = fresh;
    let above = 0;
    const top = viewOf(room, el).top;
    for (const row of el.querySelectorAll<HTMLElement>("[data-row-key]")) {
      const key = row.dataset.rowKey ?? "";
      const height = row.offsetHeight;
      const was = measured.heights.get(key) ?? ROW_HEIGHT;
      heights.set(key, height);
      if (height === was) continue;
      changed = true;
      const index = Number(row.dataset.rowIndex);
      if ((tops[index] ?? 0) + was <= top) above += height - was;
    }
    if (!changed) return;
    shift.current = above;
    setMeasured({ width, heights });
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: the scroller is the panel's, there from the start
  useLayoutEffect(() => {
    const el = ref.current;
    const room = scroller.current;
    if (!el || !room) return;
    const measure = () => setView(viewOf(room, el));
    measure();
    room.addEventListener("scroll", measure, { passive: true });
    if (typeof ResizeObserver === "undefined")
      return () => room.removeEventListener("scroll", measure);
    const observer = new ResizeObserver(measure);
    observer.observe(room);
    return () => {
      room.removeEventListener("scroll", measure);
      observer.disconnect();
    };
  }, []);

  // A row the pointer made active is already under it: it never scrolls
  // (a half-shown last row slid up under the pointer). The keyboard's does.
  const fromPointer = useRef(false);
  const hover = (index: number) => {
    // Only a change runs the effect that clears the flag.
    if (index !== active) fromPointer.current = true;
    onHover(index);
  };

  // Keep the keyboard's row on screen. Only the row's change moves the
  // list, not its rows being measured, nor the same row in a new place.
  const shownKey = useRef<string | undefined>(undefined);
  // biome-ignore lint/correctness/useExhaustiveDependencies: tops read, not watched
  useEffect(() => {
    const el = ref.current;
    const room = scroller.current;
    const key = keys[active];
    const same = key !== undefined && key === shownKey.current;
    shownKey.current = key;
    if (same) return;
    if (fromPointer.current) {
      fromPointer.current = false;
      return;
    }
    if (!el || !room || active < 0) return;
    // In the scroller's terms, and clear of what it pins at its top.
    const rowTop = tops[active] ?? 0;
    const rowBottom = (tops[active + 1] ?? rowTop + ROW_HEIGHT) - ROW_GAP_PX;
    const top = el.offsetTop + rowTop;
    const bottom = el.offsetTop + rowBottom;
    const pinned = pinnedHeight(room);
    if (top < room.scrollTop + pinned) room.scrollTop = top - pinned;
    else if (bottom > room.scrollTop + room.clientHeight)
      room.scrollTop = bottom - room.clientHeight;
  }, [active]);

  const total = keys.length;
  const [first, last] = rowsInView(tops, view.top, view.height, OVERSCAN);

  return (
    <div
      ref={ref}
      id="search-results-list"
      role="listbox"
      aria-label={`${courses.length} ${courses.length === 1 ? "course" : "courses"}${notOffered.length > 0 ? `, ${notOffered.length} not offered this term` : ""}`}
      className="relative shrink-0 grow"
      onPointerLeave={() => setHoverCourse(null)}
    >
      <RowList divided style={{ height: tops[total] }}>
        {courses.slice(first, last).map((course, i) => {
          const index = first + i;
          return (
            <ResultRow
              key={course.code}
              index={index}
              top={tops[index] ?? 0}
              course={course}
              fit={fit}
              inPlan={inPlan.get(course.code) ?? null}
              color={colors?.[course.code] ?? COURSE_PALETTE[0]}
              sortNote={sortNote(course)}
              active={index === active}
              onOpen={() => onOpen(index)}
              onHover={() => {
                hover(index);
                setHoverCourse(course.code);
              }}
            />
          );
        })}
        {notOffered
          .slice(
            Math.max(0, first - courses.length),
            Math.max(0, last - courses.length),
          )
          .map((match, i) => {
            const index = Math.max(first, courses.length) + i;
            return (
              <NotOfferedRow
                key={notOfferedKey(match.code)}
                index={index}
                top={tops[index] ?? 0}
                match={match}
                active={index === active}
                onOpen={() => onOpen(index)}
                onHover={() => {
                  hover(index);
                  setHoverCourse(null);
                }}
              />
            );
          })}
      </RowList>
    </div>
  );
});

/** A not-offered row's key, apart from the term's own rows' codes. */
const notOfferedKey = (code: string) => `not-offered-${code}`;

function ResultRow({
  index,
  top,
  course,
  fit,
  inPlan,
  color,
  sortNote,
  active,
  onOpen,
  onHover,
}: {
  index: number;
  /** Where it starts in the list. */
  top: number;
  course: Course;
  fit: FitContext | null;
  inPlan: "placed" | "bookmarked" | null;
  /** The schedule's color for it, once it's placed. */
  color: CourseColor;
  /** What the list is sorted by, for this course ("★ 4.6", "12 open"). */
  sortNote: ReactNode;
  active: boolean;
  onOpen: () => void;
  onHover: () => void;
}) {
  const genEds = [
    ...new Set(course.genEds.flatMap((g) => g.map((o) => o.code))),
  ];
  const summary = summaryWords(course, fit, useEasternLabel());
  // Nothing here adds it: you add a section, never a course, from its rows
  // (docs/decisions.md, "Add sections, bookmark courses").
  // No tooltip: hovering a result shows its sections on the calendar, which
  // one would cover.
  return (
    <CourseResultRow
      code={course.code}
      title={course.title}
      credits={course.credits}
      genEds={genEds}
      note={sortNote}
      meta={
        inPlan === "placed"
          ? [<OnSchedule key="placed" color={color} />]
          : summary.phrases
      }
      warning={inPlan === "placed" ? undefined : summary.warning}
      id={`search-result-${index}`}
      role="option"
      aria-selected={active}
      tabIndex={-1}
      data-course-result={course.code}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter") onOpen();
      }}
      // Only a pointer that moves previews: a finger's tap would preview on
      // touch down, and iOS Safari drops the click of a tap that content
      // appears under; and results appearing under a resting pointer would
      // take the cursor from the top one.
      onPointerMove={(e) => {
        if (!active && pointerMoved(e.nativeEvent)) onHover();
      }}
      state={active ? "previewed" : undefined}
      data-row-key={course.code}
      data-row-index={index}
      align="start"
      className="absolute inset-x-0 cursor-pointer"
      style={{ top, minHeight: ROW_HEIGHT }}
      trail={
        inPlan === "bookmarked" ? (
          <span className="flex size-5 items-center justify-center text-muted">
            <Bookmark size={14} fill="currentColor" aria-hidden="true" />
            <span className="sr-only">Bookmarked</span>
          </span>
        ) : undefined
      }
    />
  );
}

/**
 * A course you're taking says so, in its color on the week: how its sections
 * fit around a schedule it's already in isn't a question.
 */
function OnSchedule({ color }: { color: CourseColor }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        aria-hidden="true"
        className={cn("size-2", RADIUS.dot)}
        style={dotStyle(color)}
      />
      On your schedule
    </span>
  );
}

/**
 * A course the term doesn't have, after its own results: greyed, nothing
 * to add, and when it does run ("Not offered in Spring 2027 · Usually fall
 * only · Next likely Fall 2027"). Opening it shows its details, which
 * offer the term that has it when Testudo lists one.
 */
function NotOfferedRow({
  index,
  top,
  match,
  active,
  onOpen,
  onHover,
}: {
  index: number;
  top: number;
  match: NotOfferedMatch;
  active: boolean;
  onOpen: () => void;
  onHover: () => void;
}) {
  return (
    <CourseResultRow
      code={match.code}
      title={match.title ?? match.code}
      credits={match.credits ?? undefined}
      note={match.status}
      meta={match.when}
      aria-label={`${match.code} ${match.title ?? ""}. ${match.words}`}
      id={`search-result-${index}`}
      role="option"
      aria-selected={active}
      tabIndex={-1}
      data-not-offered={match.code}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter") onOpen();
      }}
      onPointerMove={(e) => {
        if (!active && pointerMoved(e.nativeEvent)) onHover();
      }}
      state={active ? "previewed" : undefined}
      data-row-key={notOfferedKey(match.code)}
      data-row-index={index}
      className="absolute inset-x-0 cursor-pointer text-muted"
      style={{ top, minHeight: ROW_HEIGHT }}
    />
  );
}

/**
 * What a result says of its sections, by how many there are (DESIGN §5):
 * one section is the class, so when it meets and whether it fits; more,
 * how many fit.
 */
function summaryWords(
  course: Course,
  fit: FitContext | null,
  /** Its times say "ET" (`useEasternLabel`). */
  eastern: boolean,
): {
  phrases: readonly (string | readonly string[])[];
  warning?: ReactNode;
} {
  const summary = resultSummary(course, fit);
  switch (summary.kind) {
    case "none":
      return { phrases: ["No sections this term"] };
    case "some":
      return {
        phrases: [
          sectionCountWords(summary.sections, summary.fit).split(" · "),
        ],
      };
    case "one": {
      const timed = eastern && course.sections.some(hasSetTimes);
      const when = `${summary.when}${timed ? "\u00a0ET" : ""}`.split(" · ");
      const words = summary.fit ? resultFitWords(summary.fit) : null;
      if (!words || !summary.fit) return { phrases: when };
      // After a "·", as "none fit" is: no capital. What's in the way has a
      // line of its own, and does.
      return summary.fit.kind === "fits"
        ? {
            // "fits" is said of when it meets, so it wraps with the last
            // of it, never onto a line alone.
            phrases: [
              ...when.slice(0, -1),
              [...when.slice(-1), words.toLowerCase()],
            ],
          }
        : { phrases: when, warning: <FitProblem label={summary.fit} /> };
    }
  }
}

const FILTER_WORDS: Record<FilterName, string> = {
  "gen-eds": "The gen-eds filter",
  credits: "The credits filter",
  fits: "Fits my schedule",
  "open-seats": "The open seats filter",
  level: "The level filter",
};

function activeFilters(filters: SearchFilters): FilterName[] {
  const on: FilterName[] = [];
  if (filters.genEds.length) on.push("gen-eds");
  if (filters.credits.length) on.push("credits");
  if (filters.fitsMyPlan) on.push("fits");
  if (filters.openSeats) on.push("open-seats");
  if (filters.levels.length) on.push("level");
  return on;
}

function without(filters: SearchFilters, name: FilterName): SearchFilters {
  switch (name) {
    case "gen-eds":
      return { ...filters, genEds: [] };
    case "credits":
      return { ...filters, credits: [] };
    case "fits":
      return { ...filters, fitsMyPlan: false };
    case "open-seats":
      return { ...filters, openSeats: false };
    case "level":
      return { ...filters, levels: [] };
  }
}

/** What to try next: the filter that may be hiding it, then other words for it. */
function noResultsLine(typed: boolean, on: readonly FilterName[]): string {
  const [first] = on;
  if (!first)
    return "Not this term, anyway. Try a course code, a word from the title, or an instructor's last name.";
  if (!typed)
    return on.length === 1
      ? `${FILTER_WORDS[first]} may be why.`
      : "Nothing fits all of those at once. Try fewer filters.";
  const filter = on.length === 1 ? FILTER_WORDS[first] : "Your filters";
  return `${filter} may be hiding it. If not, try a course code or a word from the title.`;
}

/** Says what to change: "No courses match "xyz"", and the filter to turn off when one may be why. */
function NoResults({
  query,
  filters,
  uncounted,
  onClearFilter,
  onGenEd,
}: {
  query: string;
  filters: SearchFilters;
  /** No seat counts yet, so Open seats isn't what hid anything. */
  uncounted: boolean;
  onClearFilter: (next: SearchFilters) => void;
  /** Its courses, in place of its name in the box. */
  onGenEd: (code: GenEdCode) => void;
}) {
  const on = activeFilters(filters).filter(
    (name) => !(uncounted && name === "open-seats"),
  );
  const q = query.trim();
  const only = on.length === 1 ? on[0] : undefined;
  // A gen-ed's name is a filter's, not a course's.
  const genEd = genEdNamed(q);
  return (
    <div role="status" className="flex min-h-0 flex-1 flex-col">
      <EmptyState
        headingLevel={3}
        className={SEARCH_EMPTY_PLACE}
        title={q ? `No courses match "${q}"` : "No courses match"}
        line={
          genEd
            ? `${GEN_ED_LABELS[genEd]} is a gen-ed, ${genEd}.`
            : noResultsLine(q !== "", on)
        }
        secondary={
          genEd
            ? { label: `Show ${genEd} courses`, onClick: () => onGenEd(genEd) }
            : on.length > 0
              ? {
                  label: only ? "Turn it off" : "Turn filters off",
                  onClick: () =>
                    onClearFilter(only ? without(filters, only) : NO_FILTERS),
                }
              : undefined
        }
      />
    </div>
  );
}

/** The canvas says what failed, with Try again. */
const NO_CATALOG = "You can search once the catalog loads.";

/** The results' own shape while the term loads: the count's line, then rows. */
function ResultsSkeleton() {
  return (
    <div className="flex flex-col" data-testid="search-loading">
      {/* As tall as the line it holds the place of, with its Sort button. */}
      <div className="flex h-11 items-center px-4 md:h-9">
        <Skeleton className="h-2.5 w-20" />
      </div>
      <RowSkeleton rows={4} label="Loading courses" />
    </div>
  );
}
