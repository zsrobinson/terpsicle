import { useQueryClient } from "@tanstack/react-query";
import { useSearch } from "@tanstack/react-router";
import { cn } from "cn";
import { Check, ChevronDown, X } from "lucide-react";
import {
  memo,
  type ReactNode,
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { PanelNote } from "~/components/panel";
import { focusInDrawer } from "~/components/workbench/drawer-raise";
import { opensDrill } from "~/components/workbench/drill-focus";
import { wildcardDetail, wildcardLabel } from "~/core/catalog/wildcard";
import {
  fourYearSearchInfo,
  searchFourYearCourses,
} from "~/core/four-year/search";
import { fourYearTermLabel } from "~/core/four-year/terms";
import { parsePlaceholder } from "~/core/four-year/wildcards";
import {
  offeredTermsIn,
  offeringGlance,
  offeringSummary,
} from "~/core/history/offering-pattern";
import {
  CourseCodeSchema,
  type CourseSearchRow,
  type DeptCode,
  GEN_ED_LABELS,
  type TermId,
  type Wildcard,
} from "~/core/schema";
import {
  type FourYearTerm,
  type FourYearWildcardEntry,
  WILDCARD_CREDITS,
} from "~/core/schema/four-year";
import { PLAN_QUERY_MAX } from "~/core/schema/plan-url";
import {
  isFiltering,
  NO_FILTERS,
  type SearchFilters,
} from "~/core/search/filters";
import { genEdNamed } from "~/core/search/gen-ed-names";
import { filterParams, filtersFromParams } from "~/core/search/url";
import type { WildcardSearchInfo } from "~/core/search/wildcards";
import { COARSE_POINTER } from "~/hooks/use-media-query";
import { focusToReplace, searchKeyWords } from "~/lib/shortcuts";
import { type OfferingHistory, useOfferingHistory } from "~/state/offerings";
import { rowDocs, useSearchIndex } from "~/state/search-engine";
import {
  ActionMenu,
  ActionMenuRadioGroup,
  ActionMenuRadioItem,
} from "~/ui/action-menu";
import { Button } from "~/ui/button";
import { Chip } from "~/ui/chip";
import {
  COURSE_SEARCH_TIP,
  CourseResultRow,
  CourseSearchField,
  enterRow,
  SEARCH_EMPTY_PLACE,
} from "~/ui/course-search";
import { EmptyState } from "~/ui/empty-state";
import { FilterChips, type FilterName } from "~/ui/filter-chips";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { InlineError } from "~/ui/inline-error";
import { ListRow, ROW_COVER, ROW_REVEAL } from "~/ui/list-row";
import { pointerMoved } from "~/ui/pointer";
import { RADIUS } from "~/ui/radius";
import { RowSkeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import {
  addCourse,
  addPlaceholder,
  entryName,
  pickForPlaceholder,
} from "./actions";
import { useCourseSearch, useFourYearFacts } from "./data";
import {
  CreditsField,
  OrderButtons,
  RemoveFooter,
  TermField,
} from "./entry-controls";
import { useGenEdStarts } from "./gen-eds";
import { useModel, usePlanNav } from "./model";
import { useSearchFocus } from "./search-focus";
import { useCreditsLine } from "./summary";
import { showPlanNote } from "./toasts";
import { PlanView } from "./views";
import { showAdded } from "./workbench-store";

// The Search tool (V3 §2.9, docs/PRODUCT-MODEL.md §3): every course in
// the course index, any term, on the same engine, box, chips and rows as the
// scheduler's Search (~/core/search, ~/ui/course-search), each row saying when
// the course runs where Schedule's has seats. A semester card's "Add a
// course" scopes it to that semester (`?semester=`), said by a chip you can
// remove; without one, Add goes to the semester its menu names. Typing
// CMSC4XX or "any DSHS", or one GenEd chip alone, offers a placeholder
// first. From a placeholder's "Pick a course", results are what can replace
// it; from a GenEd you still need, its chip is on. Before anything's typed,
// those GenEds are the list.

export const SEARCH_INPUT_ID = "plan-search";

/** The chips the course index can answer: it has no sections. */
const PLAN_FILTERS: readonly FilterName[] = ["gen-eds", "credits", "level"];

/** Enter in the box acts on the highlighted result, else the top one. */
const ENTER = "↵";

const rowId = (index: number) => `plan-search-result-${index}`;

/** Memoized: a row draws again when it changes, not with every letter. */
const ResultRow = memo(function ResultRow({
  index,
  row,
  action,
  actionLabel,
  onAct,
  addedTo = null,
  active,
  enter,
  onPoint,
  history,
}: {
  index: number;
  row: CourseSearchRow;
  action: string;
  actionLabel: string;
  onAct: (code: string) => void;
  /** The semester it's already in, when that's the one you're adding to: no second copy. */
  addedTo?: FourYearTerm | null;
  /** The arrow keys' or the pointer's row, which Enter takes. */
  active: boolean;
  /** Enter in the box would act on it. */
  enter: boolean;
  /** The pointer moved onto it. */
  onPoint: (index: number) => void;
  /** The rows' departments' offering history, once it's in. */
  history: Offerings | null;
}) {
  const nav = usePlanNav();
  const { doc } = useModel();
  const [code, title, min, max, genEds] = row;
  // "Added" already names the semester you're adding to.
  const where = doc.entries
    .filter((e) => e.kind === "course" && e.code === code && e.term !== addedTo)
    .map((e) => fourYearTermLabel(e.term));
  return (
    <CourseResultRow
      as="li"
      id={rowId(index)}
      code={code}
      title={title}
      credits={{ min, max }}
      genEds={genEds}
      note={where.length > 0 ? `In ${where.join(", ")}` : undefined}
      // Where Schedule's rows have seats: when it runs, in words. Until the
      // history's in, the usual answer's room, so no line wraps as it comes.
      meta={
        history ? (
          runsWhen(code, history)
        ) : (
          <span aria-hidden="true" className="invisible">
            Fall and spring
          </span>
        )
      }
      onPointerMove={(e) => {
        if (!active && pointerMoved(e.nativeEvent)) onPoint(index);
      }}
      state={active ? "previewed" : undefined}
      action={
        addedTo ? (
          <WithTooltip label={`Already in ${fourYearTermLabel(addedTo)}`}>
            <span
              data-testid="plan-search-added"
              // The action column hangs 6px into the row's padding, for a
              // button's edge. Words end where the rows' words do.
              className="mr-1.5 flex items-center gap-1 whitespace-nowrap text-muted text-xs"
            >
              <Check size={13} aria-hidden="true" />
              Added
              <span className="sr-only"> to {fourYearTermLabel(addedTo)}</span>
            </span>
          </WithTooltip>
        ) : (
          <WithTooltip label={actionLabel} shortcut={enter ? ENTER : undefined}>
            <Button
              variant="outline"
              size="row"
              aria-label={actionLabel}
              // Above the row's About button, which covers the whole row.
              className={cn("relative z-10", active ? undefined : ROW_REVEAL)}
              onClick={() => onAct(code)}
            >
              {action}
            </Button>
          </WithTooltip>
        )
      }
    >
      {(lines) => (
        <button
          type="button"
          {...opensDrill(`course:${code}`)}
          onClick={() =>
            nav.go({ course: code, credit: undefined }, { drill: true })
          }
          className={cn("block w-full min-w-0 text-left", ROW_COVER)}
        >
          {lines}
        </button>
      )}
    </CourseResultRow>
  );
});

/** What a row's offering reads: the history, and the newest term Testudo lists. */
type Offerings = {
  readonly history: OfferingHistory;
  readonly now: TermId;
};

/** "Fall and spring", "Every other fall", "Not enough history to tell". */
function runsWhen(code: string, { history, now }: Offerings): string {
  const { recorded, depts } = history;
  const offered = offeredTermsIn(depts, [code]);
  return offeringGlance(offeringSummary({ offered, recorded, now }));
}

/** The offering history of the courses a search shows. */
function useResultOfferings(
  rows: readonly CourseSearchRow[] | undefined,
): Offerings | null {
  const depts = useMemo(
    () => [...new Set((rows ?? []).map((r) => r[0].slice(0, 4)))].sort(),
    [rows],
  );
  const history = useOfferingHistory(depts);
  const now = useFourYearFacts((s) => s.latestTermId);
  return useMemo(
    () => (history && now ? { history, now } : null),
    [history, now],
  );
}

/** The placeholder Search is picking a course for, if it is. */
function useResolving(): FourYearWildcardEntry | null {
  const { doc } = useModel();
  const { wildcard } = usePlanNav().search;
  const entry = wildcard
    ? doc.entries.find((e) => e.id === wildcard)
    : undefined;
  return entry?.kind === "wildcard" ? entry : null;
}

/**
 * The placeholder Search is picking a course for: its name, with the way back
 * to every course, then its semester, its place there and its credits.
 */
function Resolving({
  entry,
  onStop,
}: {
  entry: FourYearWildcardEntry;
  onStop: () => void;
}) {
  return (
    <div className="space-y-1">
      <p className="flex min-h-7 items-center gap-2 text-muted text-xs">
        <span className="min-w-0 flex-1">Picking for {entryName(entry)}</span>
        <WithTooltip label="Search every course">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Search every course"
            onClick={onStop}
          >
            <X aria-hidden="true" />
          </Button>
        </WithTooltip>
      </p>
      <div className="flex flex-wrap items-center gap-x-1">
        <TermField entry={entry} />
        <OrderButtons entry={entry} />
        <span className="ml-auto flex">
          <CreditsField entry={entry} />
        </span>
      </div>
    </div>
  );
}

/** The Search view, on its route (`/plan/search`). */
export function SearchView() {
  const { doc, target } = useModel();
  const nav = usePlanNav();
  // The URL keeps the query (`?q=`, replaced as you type) so Back from a
  // course lands on the same results; this mirrors it so typing never waits.
  const urlQuery = useSearch({ from: "/_app/plan", select: (s) => s.q }) ?? "";
  const [query, setQuery] = useState(urlQuery);
  const written = useRef(urlQuery);
  useEffect(() => {
    if (urlQuery === written.current) return;
    written.current = urlQuery;
    setQuery(urlQuery);
  }, [urlQuery]);
  const type = (text: string) => {
    // Past what the URL keeps, reading it back would empty the box.
    const next = text.slice(0, PLAN_QUERY_MAX);
    setQuery(next);
    written.current = next;
    nav.go({ q: next === "" ? undefined : next }, { replace: true });
  };
  const { gened, credits, level } = nav.search;
  const filters = useMemo(
    () => filtersFromParams({ gened, credits, level }),
    [gened, credits, level],
  );
  // A chip is a place Back returns from, as in the scheduler's Search.
  const setFilters = (next: SearchFilters) => {
    const { gened, credits, level } = filterParams(next);
    nav.go({ gened, credits, level });
  };
  // The box and the chips answer at once; what they find follows in a render
  // the next key interrupts, so a letter never waits for its results.
  const asking = useMemo(() => ({ query, filters }), [query, filters]);
  const shown = useDeferredValue(asking);
  const input = useRef<HTMLInputElement>(null);
  const {
    rows,
    failed: searchFailed,
    stale: searchStale,
    retry: retrySearch,
  } = useCourseSearch();
  const client = useQueryClient();
  const index = useSearchIndex(rows, rowDocs);
  const info = useMemo(() => (rows ? fourYearSearchInfo(rows) : null), [rows]);

  const resolving = useResolving();
  const planCredits = useCreditsLine();
  const starts = useGenEdStarts();

  const asked = useSearchFocus((s) => s.asked);
  useEffect(() => {
    // On a phone the panel is in the drawer, which goes up for the box.
    const { answered, replace } = useSearchFocus.getState();
    if (asked <= answered) return;
    useSearchFocus.setState({ answered: asked });
    focusInDrawer(input.current, replace);
  }, [asked]);

  const result = useMemo(
    () =>
      rows && index
        ? searchFourYearCourses(index, rows, shown.query, shown.filters, {
            wildcard: resolving?.wildcard ?? null,
          })
        : null,
    [rows, index, shown, resolving],
  );
  const offerings = useResultOfferings(result?.rows);
  const offer = resolving
    ? null
    : placeholderOffer(shown.query, shown.filters, info);
  // A code Testudo's list doesn't have (an honors seminar that isn't
  // offered now, a course since dropped): it can still go in the plan, and
  // its course info answers what Testudo can't (V3 §2.8).
  const unlisted =
    resolving || offer || !rows ? null : unlistedCode(shown.query, rows);
  const targetName = fourYearTermLabel(target);
  // A whole first row under the field: with less than about two rows' room
  // (a small phone at 200% text, as Schedule's `few-rows`), the filters and
  // the semester above the results leave it none, so a new query's list
  // scrolls just far enough to show it. With room, nothing moves.
  const listed = (result?.total ?? 0) > 0 || offer !== null || !!unlisted;
  // biome-ignore lint/correctness/useExhaustiveDependencies: on a new query's first list only
  useLayoutEffect(() => {
    const row = listed ? document.getElementById(rowId(0)) : null;
    const body = row?.closest<HTMLElement>("[data-panel-body]");
    if (!row || !body) return;
    const rem = Number.parseFloat(
      getComputedStyle(document.documentElement).fontSize,
    );
    if (body.clientHeight >= 20 * rem) return;
    const at = row.getBoundingClientRect();
    const room = body.getBoundingClientRect();
    const over = at.bottom - room.bottom;
    if (over > 0) body.scrollTop += Math.min(over, at.top - room.top);
  }, [shown.query, listed]);
  const inTarget = useMemo(
    () =>
      new Set(
        doc.entries.flatMap((e) =>
          e.kind === "course" && e.term === target ? [e.code] : [],
        ),
      ),
    [doc, target],
  );

  // The row Enter takes: the arrow keys' or the pointer's, whichever moved
  // last, as in Schedule's Search. The placeholder offer, then the courses.
  const [active, setActive] = useState(-1);
  // The pointer is already on its row: pointing never scrolls the list, nor
  // reads the row out.
  const [pointed, setPointed] = useState(false);
  const point = useCallback((index: number) => {
    setActive(index);
    setPointed(true);
  }, []);
  const first = offer || unlisted ? 1 : 0;
  const count = first + (result?.rows.length ?? 0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on these inputs only
  useEffect(() => setActive(-1), [query, filters, resolving]);
  useEffect(() => {
    if (active >= 0 && !pointed)
      document.getElementById(rowId(active))?.scrollIntoView?.({
        block: "nearest",
      });
  }, [active, pointed]);

  const addOffer = (wildcard: Wildcard) => {
    const added = addPlaceholder(doc, wildcard, target);
    if (!added) return;
    showAdded(added);
    type("");
    if (!query.trim()) setFilters(NO_FILTERS);
    // As after a course: what's typed next is the next one.
    if (!window.matchMedia(COARSE_POINTER).matches)
      focusToReplace(input.current);
  };
  const pick = useCallback(
    (code: string) => {
      if (!resolving) return;
      void pickForPlaceholder(resolving.id, code, client);
      nav.go({ wildcard: undefined, q: undefined });
    },
    [resolving, client, nav],
  );
  const add = useCallback(
    (code: string) => {
      if (inTarget.has(code))
        return showPlanNote(`${code}'s already in ${targetName}`);
      showAdded(addCourse(doc, code, target, useSearchFocus.getState().via));
      // What's typed next is the next course. Not on a phone, where it would
      // bring the keyboard up over the list.
      if (!window.matchMedia(COARSE_POINTER).matches)
        focusToReplace(input.current);
    },
    [inTarget, targetName, doc, target],
  );
  /** Enter: what the row's button does. */
  const actOn = (index: number) => {
    if (offer && index === 0) return addOffer(offer);
    if (unlisted && index === 0) return add(unlisted);
    const code = result?.rows[index - first]?.[0];
    if (!code) return;
    if (resolving) return pick(code);
    add(code);
  };
  const enterAt = enterRow(active, first + (result?.rows.length ?? 0));
  const activeWords =
    unlisted && active === 0
      ? `${unlisted}, not in Testudo's course list. Enter adds it to ${targetName}.`
      : describeRow(
          active,
          offer,
          result?.rows[active - first],
          resolving ? "picks it" : `adds it to ${targetName}`,
        );

  return (
    <PlanView
      tab="search"
      field={
        <CourseSearchField
          size="band"
          inputRef={input}
          id={SEARCH_INPUT_ID}
          query={query}
          onQueryChange={type}
          tokens={
            info
              ? { info, filters, onFiltersChange: (next) => setFilters(next) }
              : undefined
          }
          count={count}
          pending={shown !== asking}
          active={active}
          onActiveChange={(next) => {
            setActive(next);
            setPointed(false);
          }}
          onPick={actOn}
          placeholder="Course, title, CMSC4XX or GenEd"
          tooltip={COURSE_SEARCH_TIP.withoutInstructors}
          shortcut={{
            key: "/",
            label: resolving
              ? "Search every course in Testudo from anywhere. Enter picks the top one"
              : "Search every course in Testudo from anywhere. Enter adds the top one",
            field: searchKeyWords(),
          }}
        />
      }
      footer={
        <RemoveFooter
          entries={resolving ? [resolving] : []}
          onGone={() =>
            nav.back({ tab: undefined, wildcard: undefined, q: undefined })
          }
        />
      }
    >
      <div className="space-y-2 px-4 pt-3 pb-2">
        <p className="sr-only" aria-live="polite" aria-atomic="true">
          {pointed ? "" : activeWords}
        </p>
        <ResultsSaid
          count={result ? result.total : null}
          extra={
            offer
              ? `A placeholder, ${offer.kind === "pattern" ? offer.pattern : `any ${offer.code} course`}, comes first.`
              : unlisted
                ? `${unlisted} isn't in Testudo's course list; you can still add it.`
                : ""
          }
        />
        {resolving ? null : (
          <FilterChips
            filters={filters}
            onChange={(next) => setFilters(next)}
            show={PLAN_FILTERS}
            found={result ? result.total : null}
          />
        )}
        {resolving ? (
          <Resolving
            entry={resolving}
            onStop={() => nav.go({ wildcard: undefined, q: undefined })}
          />
        ) : (
          // The plan's running total beside where the next course goes: with
          // Search open, Overview isn't there to say it.
          <div className="flex min-h-6 flex-wrap items-center justify-between gap-x-3 gap-y-1 text-muted text-xs">
            {nav.search.semester === target ? <ScopeChip /> : <TargetMenu />}
            {planCredits ? <span className="tnum">{planCredits}</span> : null}
          </div>
        )}
      </div>

      {offer ? (
        <ListRow
          id={rowId(0)}
          className="border-b"
          onPointerMove={(e) => {
            if (active !== 0 && pointerMoved(e.nativeEvent)) point(0);
          }}
          state={active === 0 ? "previewed" : undefined}
          action={
            <WithTooltip
              label={`Add it to ${targetName}`}
              shortcut={enterAt === 0 ? ENTER : undefined}
            >
              {/* The rows' size, so every Add ends on one line. */}
              <Button
                size="row"
                aria-label={`Add ${offer.kind === "pattern" ? offer.pattern : wildcardLabel(offer)} to ${targetName}`}
                onClick={() => addOffer(offer)}
              >
                Add
              </Button>
            </WithTooltip>
          }
          secondary={
            <span className="block truncate">
              {offer.kind === "pattern"
                ? wildcardLabel(offer)
                : `Any ${wildcardDetail(offer) ?? offer.code} course`}
              , {WILDCARD_CREDITS.default} cr until you pick one
            </span>
          }
        >
          Add a placeholder:{" "}
          <span className="ident font-semibold">
            {offer.kind === "pattern" ? offer.pattern : offer.code}
          </span>
        </ListRow>
      ) : null}

      {unlisted ? (
        <ListRow
          id={rowId(0)}
          className="border-b"
          onPointerMove={(e) => {
            if (active !== 0 && pointerMoved(e.nativeEvent)) point(0);
          }}
          state={active === 0 ? "previewed" : undefined}
          action={
            inTarget.has(unlisted) ? (
              <span className="flex items-center gap-1 text-muted text-xs">
                <Check size={13} aria-hidden="true" />
                Added
              </span>
            ) : (
              <WithTooltip
                label={`Add ${unlisted} to ${targetName}`}
                shortcut={enterAt === 0 ? ENTER : undefined}
              >
                <Button
                  variant="outline"
                  size="row"
                  aria-label={`Add ${unlisted} to ${targetName}`}
                  onClick={() => add(unlisted)}
                >
                  Add
                </Button>
              </WithTooltip>
            )
          }
          secondary="Not in Testudo's course list. You can give it a title, credits and GenEds."
        >
          <span className="ident font-semibold">{unlisted}</span>
        </ListRow>
      ) : null}

      {searchStale ? (
        <InlineError
          className="px-4"
          message="Terpsicle has been updated since this page opened. Reload to load the course list."
          reload
        />
      ) : searchFailed ? (
        <InlineError
          className="px-4"
          message="We couldn't load the course list. Check your connection and try again."
          onRetry={retrySearch}
          retryTooltip="Load the course list again"
        />
      ) : !result ? (
        // Under the room "N courses" takes over the list.
        <RowSkeleton
          rows={4}
          label="Loading the course list"
          className="pt-8"
        />
      ) : result.total === 0 ? (
        offer || unlisted ? null : starts &&
          !resolving &&
          shown.query.trim() === "" &&
          !isFiltering(shown.filters) ? (
          starts
        ) : (
          <div role="status" className="flex min-h-0 flex-1 flex-col">
            <EmptyState
              headingLevel={3}
              className={SEARCH_EMPTY_PLACE}
              {...nothingFound(
                shown.query.trim(),
                resolving,
                isFiltering(shown.filters),
                target === "before",
              )}
            />
          </div>
        )
      ) : (
        <>
          <div className="flex h-8 items-center gap-2 px-4 text-muted text-xs">
            <span className="tnum mr-auto">
              {result.total} {result.total === 1 ? "course" : "courses"}
            </span>
            {isFiltering(shown.filters) && !resolving ? (
              <WithTooltip label="Turn every filter off">
                <button
                  type="button"
                  onClick={() => setFilters(NO_FILTERS)}
                  className={cn(
                    "-mr-1.5 flex h-6 items-center gap-1 px-1.5 transition-colors hover:bg-hover hover:text-fg",
                    RADIUS.control,
                  )}
                >
                  <X size={11} aria-hidden="true" />
                  Clear filters
                </button>
              </WithTooltip>
            ) : null}
          </div>
          <div className={GLIDE_GROUP}>
            {/* Hover glides from row to row (~/ui/glide). */}
            <GlideFill />
            <ul aria-label="Courses">
              {result.rows.map((row, i) => {
                const index = first + i;
                return resolving ? (
                  <ResultRow
                    key={row[0]}
                    index={index}
                    row={row}
                    action="Pick"
                    actionLabel={`Use ${row[0]} for ${entryName(resolving)}`}
                    onAct={pick}
                    active={active === index}
                    enter={enterAt === index}
                    onPoint={point}
                    history={offerings}
                  />
                ) : (
                  <ResultRow
                    key={row[0]}
                    index={index}
                    row={row}
                    action="Add"
                    actionLabel={`Add ${row[0]} to ${targetName}`}
                    onAct={add}
                    addedTo={inTarget.has(row[0]) ? target : null}
                    active={active === index}
                    enter={enterAt === index}
                    onPoint={point}
                    history={offerings}
                  />
                );
              })}
            </ul>
          </div>
          {result.total > result.rows.length ? (
            <PanelNote className="tnum text-xs">
              Showing {result.rows.length} of {result.total}. Keep typing to
              narrow it down.
            </PanelNote>
          ) : null}
        </>
      )}
    </PlanView>
  );
}

/**
 * What Search says with no rows: where to start, before you've typed, else
 * what it looked for. The same empty state as Schedule's Search, in the
 * words of one that searches every term and takes placeholders.
 */
function nothingFound(
  query: string,
  resolving: FourYearWildcardEntry | null,
  filtering: boolean,
  /** Adding to Before UMD: AP, transfer and other credit. */
  credit: boolean,
): { title: string; line: ReactNode } {
  if (resolving)
    return {
      title: query ? `No courses match "${query}"` : "No courses match",
      line: query
        ? `This looks only at courses that can fill ${entryName(resolving)}.`
        : `Testudo lists no course that can fill ${entryName(resolving)}.`,
    };
  if (credit && !filtering)
    return {
      title: query ? `No courses match "${query}"` : "Find a course",
      line: (
        <>
          Search for the UMD course your credit counts as, like{" "}
          <span className="ident">MATH140</span>. Importing your transcript adds
          all of it.
        </>
      ),
    };
  const genEd = genEdNamed(query);
  if (genEd)
    return {
      title: `No courses match "${query}"`,
      line: (
        <>
          {GEN_ED_LABELS[genEd]} is a gen-ed. Type{" "}
          <span className="ident">{genEd}</span> for its courses, or to hold a
          spot for one.
        </>
      ),
    };
  if (query)
    return {
      title: `No courses match "${query}"`,
      line: filtering
        ? "Your filters may be why."
        : "Try another code, or a word from its title.",
    };
  if (filtering)
    return {
      title: "No courses match",
      line: "Turn a filter off to see more.",
    };
  return {
    title: "Find a course",
    line: (
      <>
        Type a code or title from any term. A placeholder like{" "}
        <span className="ident">CMSC4XX</span> or{" "}
        <span className="ident">DSHS</span> holds a spot.
      </>
    ),
  };
}

/**
 * Search scoped to a semester, as a semester card's "Add a course" opens
 * it: "Adding to Fall 2027" as a chip, which its ✕ removes. Add then goes
 * where the menu in its place says.
 */
function ScopeChip() {
  const { target } = useModel();
  const nav = usePlanNav();
  const name = fourYearTermLabel(target);
  return (
    <WithTooltip label={`Stop adding only to ${name}`}>
      <Chip
        on
        data-search-scope={target}
        aria-label={`Adding to ${name}. Remove`}
        onClick={() => nav.go({ semester: undefined })}
      >
        Adding to {name}
        <X data-icon="inline-end" aria-hidden="true" className="text-muted" />
      </Chip>
    </WithTooltip>
  );
}

/**
 * Where Add puts a course, said and changed in one place: a menu of every
 * column of the plan (each column's "Add a course" picks it too). It
 * replaces "Pick another semester's 'Add a course' to change it", which
 * sent you back to the board to do it. A menu, not the kit's Select: menus
 * are already on this page, and Base UI's select stays off it
 * (scripts/check-bundle.ts).
 */
function TargetMenu() {
  const { columns, target } = useModel();
  const nav = usePlanNav();
  const terms = columns.includes(target) ? columns : [...columns, target];
  return (
    // The semester goes under the words when large text leaves no room.
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      Adding to
      <ActionMenu
        title="Add courses to"
        tooltip="The semester Add puts a course in"
        className="w-[200px]"
        trigger={
          <Button
            variant="outline"
            size="sm"
            aria-label={`Adding to ${fourYearTermLabel(target)}. Change the semester`}
          >
            {fourYearTermLabel(target)}
            <ChevronDown aria-hidden="true" className="text-muted" />
          </Button>
        }
      >
        <ActionMenuRadioGroup
          value={target}
          onValueChange={(value) => {
            const term = terms.find((t) => t === value);
            // A choice, so Back takes it back (PlanNavOptions).
            if (term) nav.go({ semester: term });
          }}
        >
          {terms.map((term) => (
            <ActionMenuRadioItem key={term} value={term}>
              {fourYearTermLabel(term)}
            </ActionMenuRadioItem>
          ))}
        </ActionMenuRadioGroup>
      </ActionMenu>
    </span>
  );
}

/** Before the course list is in, only what can't be a word is a pattern. */
const NO_DEPTS: ReadonlySet<DeptCode> = new Set();

/**
 * The placeholder a search offers: what's typed ("CMSC4XX", "any DSHS"),
 * or, with nothing typed, one GenEd chip on its own (typing "DSHS " turns
 * it into the chip, and the offer stays).
 */
function placeholderOffer(
  query: string,
  filters: SearchFilters,
  info: WildcardSearchInfo | null,
): Wildcard | null {
  const parsed = parsePlaceholder(query, info?.depts ?? NO_DEPTS);
  if (parsed.kind === "wildcard") return parsed.wildcard;
  const [only, ...more] = filters.genEds;
  if (
    query.trim() === "" &&
    only &&
    more.length === 0 &&
    filters.credits.length === 0 &&
    filters.levels.length === 0
  )
    return { kind: "gen-ed", code: only };
  return null;
}

/**
 * What's typed, when it's a whole course code ("hist 299") that Testudo's
 * list doesn't have; null otherwise.
 */
function unlistedCode(
  query: string,
  rows: readonly CourseSearchRow[],
): string | null {
  const code = query.replace(/\s+/g, "").toUpperCase();
  if (!CourseCodeSchema.safeParse(code).success) return null;
  return rows.some((row) => row[0] === code) ? null : code;
}

/**
 * How many courses match, said once typing settles, as Schedule's Search
 * says it: a screen reader otherwise hears nothing as the list changes.
 */
function ResultsSaid({
  count,
  extra,
}: {
  count: number | null;
  extra: string;
}) {
  const [said, setSaid] = useState("");
  useEffect(() => {
    const text =
      count === null
        ? ""
        : `${count === 0 ? "No courses match" : `${count} ${count === 1 ? "course" : "courses"}`}.${extra ? ` ${extra}` : ""}`;
    const timer = setTimeout(() => setSaid(text), 600);
    return () => clearTimeout(timer);
  }, [count, extra]);
  return (
    <p className="sr-only" aria-live="polite" aria-atomic="true">
      {said}
    </p>
  );
}

/** What the arrow keys landed on, said aloud: rows here aren't options. */
function describeRow(
  active: number,
  offer: Wildcard | null,
  row: CourseSearchRow | undefined,
  enterDoes: string,
): string {
  if (active < 0) return "";
  if (offer && active === 0)
    return `Placeholder ${offer.kind === "pattern" ? offer.pattern : offer.code}. Enter adds it.`;
  return row ? `${row[0]}, ${row[1]}. Enter ${enterDoes}.` : "";
}
