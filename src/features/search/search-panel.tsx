import { cn } from "cn";
import { Bookmark, ChevronDown, Plus } from "lucide-react";
import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { COURSE_PALETTE } from "~/core/color";
import { type FitContext, sectionToAdd } from "~/core/fit";
import type { NotOfferedMatch } from "~/core/history/offered";
import type {
  Course,
  CourseCode,
  CourseColor,
  DeptCode,
  SectionCode,
  TermId,
} from "~/core/schema";
// Not the ~/core/search barrel: it carries the text index, which loads
// on its own (~/state/search-engine).
import {
  isFiltering,
  NO_FILTERS,
  type SearchFilters,
} from "~/core/search/filters";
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
import { dotStyle } from "~/features/calendar/tint";
import { openCourse } from "~/features/courses/actions";
import { switchSection } from "~/features/schedule/actions";
import { useFocusRequest } from "~/features/schedule/focus-request";
import { track } from "~/lib/analytics";
import { TONE_TEXT } from "~/lib/emphasis";
import { rowsInView, rowTops } from "~/lib/row-window";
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
} from "~/ui/course-search";
import { EmptyState } from "~/ui/empty-state";
import {
  FilterChips,
  type FilterName,
  filterWords,
  TOKEN_CHIP,
} from "~/ui/filter-chips";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { ROW_GAP_PX, ROW_REVEAL } from "~/ui/list-row";
import { PANEL_HEADER_ROW } from "~/ui/page-header";
import { PHRASE_LINE_PX, PhraseLine } from "~/ui/phrase-line";
import { RADIUS } from "~/ui/radius";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import { useTermSearch } from "./search-store";
import {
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
  const { query, filters, sort } = useTermSearch(termId);
  const setQuery = typeQuery;
  const setFilters = pickFilters;
  const results = useCourseResults(termId, query, filters, sort);
  const info = useSearchInfo(termId);
  const inputRef = useFocusRequest<HTMLInputElement>("search");
  const [active, setActive] = useState(-1);
  // While a filter's menu is open, the results bar keeps the height and lines
  // it had as the menu opened, so the list under it never moves as the picks
  // narrow it.
  const barRef = useRef<HTMLDivElement>(null);
  const [heldBar, setHeldBar] = useState<{
    height: number;
    lines: number;
  } | null>(null);
  const holdBar = (open: boolean) => {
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
  const notOffered = useNotOffered(termId, query, filters);
  const rowCount = courses.length + notOffered.length;

  useSearchAnalytics(query, filters, results);
  // A new query starts the keyboard cursor over.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on these inputs only
  useEffect(() => setActive(-1), [query, filters, sort, termId]);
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

  const open = (index: number) => {
    const course = courses[index] ?? notOffered[index - courses.length];
    if (!course) return;
    useUi.getState().setHoverCourse(null);
    track("search_result_opened", { position: index });
    openCourse(course.code);
  };

  if (!termId)
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className={cn("flex items-center px-4", FIELD_ROW)}>
          <Skeleton className="h-8 w-full" />
        </div>
        <div className="shrink-0 px-4 pt-3 pb-1">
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
    setFilters(termId, next);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* The box is the header here; screen readers still get a title. */}
      <h2 className="sr-only">Search</h2>
      <ResultCount
        count={
          results.status === "ready" && rowCount > 0 ? courses.length : null
        }
        notOffered={notOffered.length}
      />
      <div className={cn("flex items-center px-4 *:flex-1", FIELD_ROW)}>
        <CourseSearchField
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
          active={active}
          onActiveChange={(next) => {
            setActive(next);
            useUi.getState().setHoverCourse(courses[next]?.code ?? null);
          }}
          onPick={open}
          combobox={{
            listId: "search-results",
            optionId: (i) => `search-result-${i}`,
          }}
          placeholder="Course, title, instructor or GenEd"
          tooltip={COURSE_SEARCH_TIP.withInstructors}
          shortcut={{
            key: "/",
            label: "Jump to search from anywhere",
            field: searchKeyWords(),
          }}
          onBlur={() => useUi.getState().setHoverCourse(null)}
        />
      </div>
      <div className="@container shrink-0 px-4 pt-3 pb-1">
        <FilterChips
          filters={filters}
          show={CHIPS}
          more={MORE}
          onChange={(next, name) => changeFilters(next, name, "chip")}
          onMenuOpenChange={holdBar}
        />
      </div>
      {results.status === "idle" ? (
        <EmptyState
          headingLevel={3}
          className={EMPTY_PLACE}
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
      ) : results.status === "loading" ? (
        <ResultsSkeleton />
      ) : rowCount === 0 ? (
        <NoResults
          query={query}
          filters={filters}
          onClearFilter={(next) => setFilters(termId, next)}
        />
      ) : (
        <>
          <div
            ref={barRef}
            data-testid="results-bar"
            className="flex min-h-8 shrink-0 items-start gap-x-1 px-4 py-1 text-muted text-xs"
            style={heldBar ? { minHeight: heldBar.height } : undefined}
          >
            <span
              data-testid="result-count"
              className="tnum min-w-0 flex-1 overflow-hidden py-1 max-md:py-2"
            >
              <PhraseLine
                phrases={[
                  ...resultWords(courses.length, notOffered.length),
                  ...filterWords(filters, MORE),
                ]}
                lines={heldBar?.lines}
              />
            </span>
            {isFiltering(filters) ? (
              <WithTooltip label="Turn every filter off">
                <Button
                  variant="ghost"
                  size="xs"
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
          <ResultList
            courses={courses}
            notOffered={notOffered}
            sort={sort}
            active={active}
            onOpen={open}
            onHover={setActive}
          />
        </>
      )}
    </div>
  );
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
    ...(notOffered > 0 ? [`${notOffered} not offered this term`] : []),
  ];
}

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

/**
 * The results' order. Only data already here: the seats file, and ratings
 * for departments whose PlanetTerp file is loaded (it loads when you open
 * one of their courses). Each option says when it's missing some, in words
 * rather than a tooltip: menu options have none (decisions.md), and a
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
  const seatsLoaded = useTermCatalog(termId)?.seats != null;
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
            buttonVariants({ variant: "ghost", size: "xs" }),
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
  return (
    <p className="sr-only" aria-live="polite" aria-atomic="true">
      {said}
    </p>
  );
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

function ResultList({
  courses,
  notOffered,
  sort,
  active,
  onOpen,
  onHover,
}: {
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
  const canAdd = current !== null && !current.readOnly && fit !== null;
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
  // Rows above the view that turned out taller or shorter: the list scrolls
  // by as much, so what's in view stays where it was.
  const shift = useRef(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (shift.current !== 0) {
      el.scrollTop += shift.current;
      shift.current = 0;
    }
    const width = el.clientWidth;
    const fresh = width !== measured.width;
    const heights = new Map(fresh ? [] : measured.heights);
    let changed = fresh;
    let above = 0;
    for (const row of el.querySelectorAll<HTMLElement>("[data-row-key]")) {
      const key = row.dataset.rowKey ?? "";
      const height = row.offsetHeight;
      const was = measured.heights.get(key) ?? ROW_HEIGHT;
      heights.set(key, height);
      if (height === was) continue;
      changed = true;
      const index = Number(row.dataset.rowIndex);
      if ((tops[index] ?? 0) + was <= el.scrollTop) above += height - was;
    }
    if (!changed) return;
    shift.current = above;
    setMeasured({ width, heights });
  });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () =>
      setView({ top: el.scrollTop, height: el.clientHeight || 800 });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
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
  // list, not its rows being measured.
  // biome-ignore lint/correctness/useExhaustiveDependencies: tops read, not watched
  useEffect(() => {
    const el = ref.current;
    if (fromPointer.current) {
      fromPointer.current = false;
      return;
    }
    if (!el || active < 0) return;
    const top = tops[active] ?? 0;
    const bottom = (tops[active + 1] ?? top + ROW_HEIGHT) - ROW_GAP_PX;
    if (top < el.scrollTop) el.scrollTop = top;
    else if (bottom > el.scrollTop + el.clientHeight)
      el.scrollTop = bottom - el.clientHeight;
  }, [active]);

  const total = keys.length;
  const [first, last] = rowsInView(tops, view.top, view.height, OVERSCAN);

  return (
    <div
      ref={ref}
      id="search-results"
      role="listbox"
      aria-label={`${courses.length} ${courses.length === 1 ? "course" : "courses"}${notOffered.length > 0 ? `, ${notOffered.length} not offered this term` : ""}`}
      className="scroll-thin relative min-h-0 flex-1 overflow-y-auto overscroll-y-contain"
      onScroll={(e) =>
        setView({
          top: e.currentTarget.scrollTop,
          height: e.currentTarget.clientHeight || 800,
        })
      }
      onPointerLeave={() => setHoverCourse(null)}
    >
      <div
        style={{ height: tops[total] }}
        className={GLIDE_GROUP}
        data-divided=""
      >
        {/* Hover glides from result to result (~/ui/glide). */}
        <GlideFill />
        {courses.slice(first, last).map((course, i) => {
          const index = first + i;
          return (
            <ResultRow
              key={course.code}
              index={index}
              top={tops[index] ?? 0}
              course={course}
              fit={fit}
              add={
                canAdd && !inPlan.get(course.code)
                  ? (sectionToAdd(fit, course, seats)?.code ?? null)
                  : null
              }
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
      </div>
    </div>
  );
}

/** A not-offered row's key, apart from the term's own rows' codes. */
const notOfferedKey = (code: string) => `not-offered-${code}`;

function ResultRow({
  index,
  top,
  course,
  fit,
  add,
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
  /** The section its plus adds; null where there's none to add. */
  add: SectionCode | null;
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
          : summaryPhrases(course, fit)
      }
      id={`search-result-${index}`}
      role="option"
      aria-selected={active}
      tabIndex={-1}
      data-course-result={course.code}
      // Grows into course details' header (~/lib/view-transition).
      data-vt-course={course.code}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter") onOpen();
      }}
      // Only a mouse that moves previews: a finger's tap would preview on
      // touch down, and iOS Safari drops the click of a tap that content
      // appears under; and results appearing under a resting pointer would
      // take the cursor from the top one.
      onPointerMove={(e) => {
        if (e.pointerType === "mouse" && !active) onHover();
      }}
      state={active ? "previewed" : undefined}
      data-row-key={course.code}
      data-row-index={index}
      align="start"
      className="absolute inset-x-0 cursor-pointer"
      style={{ top, minHeight: ROW_HEIGHT }}
      trail={
        // Always as wide, so nothing in the row moves as its plus shows.
        <span className="flex size-5 items-center justify-center text-muted">
          {inPlan === "bookmarked" ? (
            <>
              <Bookmark size={14} fill="currentColor" aria-hidden="true" />
              <span className="sr-only">Bookmarked</span>
            </>
          ) : add ? (
            <QuickAdd course={course.code} section={add} />
          ) : null}
        </span>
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
 * Under the mouse, a result's plus: adds the section that fits without
 * opening the course. An option in a listbox holds no buttons, so this is
 * the mouse's shortcut only: ↵ opens the course, whose first button adds it.
 */
function QuickAdd({
  course,
  section,
}: {
  course: CourseCode;
  section: SectionCode;
}) {
  return (
    <WithTooltip label={`Add ${section}, which fits`} side="left">
      <span
        aria-hidden="true"
        data-quick-add={course}
        onClick={(e) => {
          e.stopPropagation();
          switchSection(course, section, "list");
        }}
        className={cn(
          "flex size-6 shrink-0 items-center justify-center hover:text-fg pointer-coarse:hidden",
          ROW_REVEAL,
          RADIUS.control,
        )}
      >
        <Plus size={16} />
      </span>
    </WithTooltip>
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
    <WithTooltip label={`When ${match.code} is offered, and where to find it`}>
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
          if (e.pointerType === "mouse" && !active) onHover();
        }}
        state={active ? "previewed" : undefined}
        data-row-key={notOfferedKey(match.code)}
        data-row-index={index}
        className="absolute inset-x-0 cursor-pointer text-muted"
        style={{ top, minHeight: ROW_HEIGHT }}
      />
    </WithTooltip>
  );
}

/**
 * What a result says of its sections, by how many there are (DESIGN §5):
 * one section is the class, so when it meets and whether it fits; more,
 * how many fit.
 */
function summaryPhrases(
  course: Course,
  fit: FitContext | null,
): readonly ReactNode[] {
  const summary = resultSummary(course, fit);
  switch (summary.kind) {
    case "none":
      return ["No sections this term"];
    case "some":
      return sectionCountWords(summary.sections, summary.fit).split(" · ");
    case "one": {
      const words = summary.fit ? resultFitWords(summary.fit) : null;
      const when = summary.when.split(" · ");
      if (!words || !summary.fit) return when;
      return [
        ...when,
        summary.fit.kind === "fits" ? (
          words
        ) : (
          <span key="fit" className={TONE_TEXT.warn}>
            {words}
          </span>
        ),
      ];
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

/** Says what to change: "No courses match "xyz"", and the filter to turn off when one may be why. */
function NoResults({
  query,
  filters,
  onClearFilter,
}: {
  query: string;
  filters: SearchFilters;
  onClearFilter: (next: SearchFilters) => void;
}) {
  const on = activeFilters(filters);
  const q = query.trim();
  const only = on.length === 1 ? on[0] : undefined;
  return (
    <div role="status" className="flex min-h-0 flex-1 flex-col">
      <EmptyState
        headingLevel={3}
        className={EMPTY_PLACE}
        title={q ? `No courses match "${q}"` : "No courses match"}
        line={
          only
            ? `${FILTER_WORDS[only]} may be why.`
            : on.length > 1
              ? "Your filters may be why."
              : "Check the spelling, or try a course code or an instructor's last name."
        }
        secondary={
          on.length > 0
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

/** The field's row: a panel header's, with room for its phone height. */
const FIELD_ROW = cn(PANEL_HEADER_ROW, "max-md:h-16");

/**
 * Centered in the panel; on a phone near the top, clear of the keyboard the
 * field brings up, so the drawer's growing under it moves nothing.
 */
const EMPTY_PLACE = "px-4 pb-8 max-md:mt-6 max-md:mb-auto";

/** Rows in the results' own shape while the term loads. */
function ResultsSkeleton() {
  return (
    <div className="flex flex-col pt-8" data-testid="search-loading">
      {[0.62, 0.74, 0.55, 0.68].map((w) => (
        <div
          key={w}
          className="mx-2 mb-1 flex gap-3 px-2 py-2"
          style={{ height: ROW_HEIGHT }}
        >
          <div className="flex h-5 w-17 shrink-0 items-center">
            <Skeleton className="h-3 w-full" />
          </div>
          <div className="flex-1">
            <div className="flex h-5 items-center">
              <Skeleton className="h-3" style={{ width: `${w * 100}%` }} />
            </div>
            <Skeleton className="mt-1 h-2.5 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
}
