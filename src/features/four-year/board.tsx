import { cn } from "cn";
import { ChevronRight, MoreHorizontal, Plus } from "lucide-react";
import {
  createContext,
  type DragEvent,
  type ReactNode,
  useContext,
  useMemo,
  useState,
} from "react";
import { termTagOf } from "~/core/catalog/term-tag";
import type { FourYearCourses } from "~/core/four-year/course-lookup";
import { columnCredits, creditsKnown } from "~/core/four-year/credits";
import { formatPlanGpa } from "~/core/four-year/gpa";
import {
  type TemplateLanding,
  templateLanding,
} from "~/core/four-year/templates";
import {
  academicYearLabel,
  academicYearOf,
  betweenTerms,
  entriesInTerm,
  type FourYearRow,
  fourYearTermLabel,
  yearsOf,
} from "~/core/four-year/terms";
import type { TermId } from "~/core/schema";
import type {
  FourYearTemplateEntry,
  FourYearTerm,
  FourYearTermStatus,
} from "~/core/schema/four-year";
import {
  ActionContextMenu,
  ActionMenu,
  ActionMenuItem,
  ActionMenuSeparator,
  ActionMenuText,
} from "~/ui/action-menu";
import { Button } from "~/ui/button";
import { DENSE_CARD_SURFACE } from "~/ui/card";
import { Digits } from "~/ui/digits";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { RADIUS } from "~/ui/radius";
import { Skeleton } from "~/ui/skeleton";
import { TermTag } from "~/ui/term-tag";
import { WithTooltip } from "~/ui/tooltip";
import { moveEntry, removeGrades } from "./actions";
import {
  draggingEntryId,
  ENTRY_DRAG_TYPE,
  EntryBlock,
  ProblemDescriptions,
} from "./block";
import { SemesterFoot, useFoot } from "./column-links";
import { useIndexDepts, useTermListSettled } from "./data";
import { DepartmentColorsProvider } from "./department-colors";
import {
  CLOSE_DRILL,
  useModel,
  usePlanNav,
  usePlanReadOnly,
  useSamplePreview,
} from "./model";
import { focusSearch } from "./search-panel";
import { PlanSummary } from "./summary";

// The four-year grid (docs/PRODUCT-MODEL.md §3, "The four-year grid"), the
// workbench's canvas, laid out as years in rows (layout A): the summary line,
// the one home of the plan's GPA, credits and GenEds; "Before UMD" folded to
// a line; then a row per school year, its fall and spring (and a winter or
// summer once one holds a course, added from the year's ⋯) side by side as
// cards of equal height, each a quiet list of one line per course. A phone
// stacks the same cards, each year's label sticky under the bar.

export const STATUS_WORDS: Record<FourYearTermStatus, string> = {
  done: "Done",
  "in-progress": "In progress",
  planned: "Planned",
};

/** Where in a column a drop at `y` lands: before the first block whose middle is below it. */
function dropIndex(
  list: HTMLElement,
  y: number,
  dragged: string | null,
): number {
  const blocks = [
    ...list.querySelectorAll<HTMLElement>("[data-entry-id]"),
  ].filter((el) => el.dataset.entryId !== dragged);
  const i = blocks.findIndex((el) => {
    const box = el.getBoundingClientRect();
    return y < box.top + box.height / 2;
  });
  return i === -1 ? blocks.length : i;
}

/**
 * A semester as a drop target. `at` is where a drop would land, among the
 * semester's blocks less the one dragged, so the column draws a line there.
 */
function useDrop(term: FourYearTerm) {
  const { doc } = useModel();
  const [at, setAt] = useState<number | null>(null);
  const accepts = (event: DragEvent) =>
    event.dataTransfer.types.includes(ENTRY_DRAG_TYPE);
  return {
    at,
    handlers: {
      onDragOver: (event: DragEvent<HTMLElement>) => {
        if (!accepts(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        const list = event.currentTarget.querySelector("ul");
        const next = list
          ? dropIndex(list, event.clientY, draggingEntryId())
          : 0;
        if (next !== at) setAt(next);
      },
      onDragLeave: (event: DragEvent) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setAt(null);
      },
      onDrop: (event: DragEvent<HTMLElement>) => {
        setAt(null);
        const id = event.dataTransfer.getData(ENTRY_DRAG_TYPE);
        const entry = doc.entries.find((e) => e.id === id);
        if (!entry) return;
        event.preventDefault();
        const list = event.currentTarget.querySelector("ul");
        const index = list ? dropIndex(list, event.clientY, id) : undefined;
        moveEntry(doc, entry, term, "drag", index);
      },
    },
  };
}

/** Search, pointed at a semester: what "Add a course" opens. */
function addCourseSearch(term: FourYearTerm) {
  return {
    tab: "search",
    semester: term,
    ...CLOSE_DRILL,
    wildcard: undefined,
    gened: undefined,
    credits: undefined,
    level: undefined,
    q: undefined,
  } as const;
}

function AddButton({ term }: { term: FourYearTerm }) {
  const nav = usePlanNav();
  const label = `Add a course to ${fourYearTermLabel(term)}`;
  // A row of the list, not a pill: the rows' 10px corner and their weak
  // hover (docs/RULES.md, R2, C3). No tooltip: it would repeat its words.
  return (
    <button
      type="button"
      aria-label={label}
      data-add-course=""
      onClick={() => {
        nav.go(addCourseSearch(term));
        focusSearch("column");
      }}
      className={cn(
        // Its hover is the card's gliding fill, as the courses' is.
        "flex h-7 w-full items-center gap-2 px-2 text-left text-muted text-sm transition-colors hover:text-fg max-md:min-h-11 [&_svg]:size-4 [&_svg]:shrink-0",
        RADIUS.row,
      )}
    >
      <Plus aria-hidden="true" />
      Add a course
    </button>
  );
}

/** Where a drop would land: a line between two rows, in ink. */
function DropLine() {
  return (
    <li
      aria-hidden="true"
      data-testid="drop-line"
      className={cn("pointer-events-none mx-2 h-0.5 bg-fg", RADIUS.mark)}
    />
  );
}

/** A semester's own items: on its ⋯ button and a right click on it. */
function SemesterMenuItems({ term }: { term: FourYearTerm }) {
  const { doc, termGpas } = useModel();
  const nav = usePlanNav();
  const graded = entriesInTerm(doc, term).some((e) => doc.grades[e.id]);
  // The semester's own GPA: a fact about it, not a figure of the page (the
  // plan's GPA is the summary line's), so it's here rather than on the card.
  const gpa = termGpas.get(term)?.gpa ?? null;
  return (
    <>
      {gpa === null ? null : (
        <ActionMenuText>
          <p className="tnum">
            {"Semester GPA "}
            <span data-private="" data-testid="term-gpa">
              {formatPlanGpa(gpa)}
            </span>
          </p>
        </ActionMenuText>
      )}
      <ActionMenuItem
        icon={<Plus aria-hidden="true" />}
        onSelect={() => {
          nav.go(addCourseSearch(term));
          focusSearch("column");
        }}
      >
        Add a course
      </ActionMenuItem>
      {graded ? (
        <>
          <ActionMenuSeparator />
          <ActionMenuItem onSelect={() => removeGrades(doc, term)}>
            Clear grades
          </ActionMenuItem>
        </>
      ) : null}
    </>
  );
}

function SemesterMenu({ term }: { term: FourYearTerm }) {
  const label = fourYearTermLabel(term);
  return (
    <ActionMenu
      title={label}
      tooltip={`Add to or change ${label}`}
      align="end"
      className="w-[200px]"
      trigger={
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`${label} options`}
          className="size-6 shrink-0"
        >
          <MoreHorizontal aria-hidden="true" />
        </Button>
      }
    >
      <SemesterMenuItems term={term} />
    </ActionMenu>
  );
}

/**
 * The sample Samples has picked, laid over the semesters: what it would do
 * to each one, and the catalog for its courses' titles. Null with none.
 */
type Ghosts = {
  readonly landing: ReadonlyMap<string, TemplateLanding>;
  readonly lookup: FourYearCourses;
};

const GhostsContext = createContext<Ghosts | null>(null);

/** The sample's courses' departments, for their titles. */
function useGhosts(): Ghosts | null {
  const { doc } = useModel();
  const preview = useSamplePreview();
  const landing = useMemo(
    () => (preview ? templateLanding(doc, preview) : null),
    [doc, preview],
  );
  const depts = useMemo(() => {
    const out = new Set<string>();
    for (const semester of preview?.semesters ?? [])
      for (const entry of semester.entries)
        if (entry.kind === "course") out.add(entry.code.slice(0, 4));
    return [...out].sort();
  }, [preview]);
  const { lookup } = useIndexDepts(depts);
  return useMemo(
    () => (landing ? { landing, lookup } : null),
    [landing, lookup],
  );
}

/**
 * One of a previewed sample's courses, where it would go: the row's own
 * line in a dashed outline, its text at full contrast (nothing faded, so it
 * reads as well as what's there: docs/PRODUCT-MODEL.md §3, Samples).
 */
function GhostRow({
  entry,
  lookup,
}: {
  entry: FourYearTemplateEntry;
  lookup: FourYearCourses;
}) {
  const course =
    entry.kind === "course" ? lookup.courses.get(entry.code) : undefined;
  const credits =
    entry.kind === "wildcard" ? entry.credits : (course?.credits.min ?? null);
  return (
    <li
      data-ghost=""
      className={cn(
        "flex min-w-0 items-baseline gap-2 border border-hairline-strong border-dashed px-2 py-1 text-xs max-md:min-h-11 max-md:items-center",
        RADIUS.row,
      )}
    >
      {entry.kind === "course" ? (
        <>
          <span className="ident shrink-0 font-medium">{entry.code}</span>
          <span className="min-w-0 flex-1 truncate">{course?.title ?? ""}</span>
        </>
      ) : (
        <span className="min-w-0 flex-1 truncate font-medium">
          {entry.wildcard.kind === "pattern" ? (
            <span className="ident">{entry.wildcard.pattern}</span>
          ) : (
            <>
              Any <span className="ident">{entry.wildcard.code}</span> course
            </>
          )}
        </span>
      )}
      {credits === null ? null : (
        <span className="tnum shrink-0">{credits} cr</span>
      )}
    </li>
  );
}

/**
 * "13 cr": a semester's credits, at the right end of its header. A bar
 * while a course in it waits on its department, which would count 0.
 */
function TermCredits({ term }: { term: FourYearTerm }) {
  const { doc, lookup, summaries, deptsFailed } = useModel();
  const summary = summaries.get(term);
  if (!summary || summary.entries === 0) return null;
  // A department that failed to load ends the wait: its courses count what
  // they can, as everywhere else on the page says they couldn't load.
  if (!creditsKnown(entriesInTerm(doc, term), lookup, deptsFailed))
    return (
      <Skeleton
        data-term-credits-skeleton=""
        className={cn("h-3 w-8 shrink-0", RADIUS.mark)}
      />
    );
  return (
    <Digits
      text={columnCredits(summary)}
      className="shrink-0 text-muted text-xs"
    />
  );
}

/**
 * One semester, a card (docs/PRODUCT-MODEL.md §3, the four-year grid): a
 * header with its name, its tag (Now, Next) or a status word (Done,
 * Planned), its credits and ⋯; a line per course; "Add a course"; and, for
 * a term Testudo lists, a foot that zooms in to it in Schedule. The Now
 * term is the one card ringed in the product's hue; the one Search adds
 * to is ringed in ink.
 */
export function TermColumn({
  term,
  className,
  heading: Heading = "h3",
}: {
  term: TermId;
  className?: string;
  /** h3 under a year's label; h2 where a semester stands alone. */
  heading?: "h2" | "h3";
}) {
  const { doc, statusOf, tags } = useModel();
  const nav = usePlanNav();
  const readOnly = usePlanReadOnly();
  const drop = useDrop(term);
  const { at, handlers } = readOnly ? { at: null, handlers: {} } : drop;
  const entries = entriesInTerm(doc, term);
  const status = statusOf(term);
  const tag = termTagOf(term, tags);
  const now = status === "in-progress";
  const picked = nav.search.tab === "search" && nav.search.semester === term;
  const foot = useFoot(term, { now: tag === "now", next: tag === "next" });
  const ghosts = useContext(GhostsContext);
  const landing = ghosts?.landing.get(term) ?? null;
  const id = `term-${term}`;
  // The rows, with the drop line where a drop would land (the dragged row
  // itself left out of the count, as the drop leaves it out).
  const dragged = at === null ? null : draggingEntryId();
  const rows: ReactNode[] = [];
  let shown = 0;
  for (const entry of entries) {
    if (at !== null && entry.id !== dragged && shown === at)
      rows.push(<DropLine key="drop-line" />);
    if (entry.id !== dragged) shown += 1;
    rows.push(<EntryBlock key={entry.id} entry={entry} status={status} />);
  }
  if (at !== null && shown <= at) rows.push(<DropLine key="drop-line" />);
  if (ghosts && landing?.kind === "fills")
    landing.entries.forEach((entry, i) => {
      rows.push(
        // biome-ignore lint/suspicious/noArrayIndexKey: a semester can list the same placeholder twice
        <GhostRow key={`ghost-${i}`} entry={entry} lookup={ghosts.lookup} />,
      );
    });
  // The header is the semester's own: a right click there opens its menu
  // (one on a course opens the course's).
  const header = (
    <header className="flex min-h-10 min-w-0 items-center gap-2 py-1.5 pr-1.5 pl-3">
      <Heading id={id} className="emph-heading min-w-0 truncate text-sm">
        {fourYearTermLabel(term)}
      </Heading>
      {tag ? (
        // Now and Next, as every product tags them; the status says the rest.
        <TermTag tag={tag} />
      ) : status === "done" && entries.length === 0 ? null : (
        // A past semester with nothing in it isn't "Done": the name is enough.
        <span className="min-w-0 truncate text-muted text-xs">
          {STATUS_WORDS[status]}
        </span>
      )}
      {landing?.kind === "keeps" ? (
        // The previewed sample leaves it alone: said, not shown by fading.
        <span
          data-sample-keeps=""
          className={cn(
            "inline-flex h-[18px] shrink-0 items-center border border-hairline-strong px-1.5 text-muted text-xs leading-none",
            RADIUS.control,
          )}
        >
          Stays as is
        </span>
      ) : null}
      <span className="flex-1" />
      {landing?.kind === "fills" ? (
        <span className="tnum shrink-0 text-muted text-xs">
          {landing.credits} cr
        </span>
      ) : (
        <TermCredits term={term} />
      )}
      {readOnly ? null : <SemesterMenu term={term} />}
    </header>
  );
  return (
    <section
      aria-labelledby={id}
      data-term={term}
      data-now={now ? "" : undefined}
      {...handlers}
      className={cn(
        // Rhea's card holding a list. No colored edge: the Now term wears
        // Four-year's hue as a 2px ring, the one Search adds to an ink one.
        "flex min-w-0 flex-col",
        DENSE_CARD_SURFACE,
        now && "ring-2 ring-primary dark:ring-primary",
        picked && "ring-2 ring-fg dark:ring-fg",
        className,
      )}
    >
      {readOnly ? (
        header
      ) : (
        <ActionContextMenu target={header} title={fourYearTermLabel(term)}>
          <SemesterMenuItems term={term} />
        </ActionContextMenu>
      )}
      {/* One glide for the card's list: hover glides from course to course,
          onto "Add a course" and the foot's links (~/ui/glide). */}
      <div className={cn(GLIDE_GROUP, "flex flex-1 flex-col")}>
        <GlideFill />
        <ul
          aria-label={`${fourYearTermLabel(term)} courses`}
          className={cn(
            "flex flex-col px-1",
            landing?.kind === "fills" && "gap-1",
          )}
        >
          {rows}
        </ul>
        {readOnly ? (
          entries.length === 0 ? (
            <p className="emph-secondary px-3 pb-3 text-xs">No courses yet</p>
          ) : (
            <div className="pb-1.5" />
          )
        ) : (
          <div className="px-1 pb-1">
            <AddButton term={term} />
          </div>
        )}
        {/* The feet line up across a row: the cards are of equal height. */}
        <div className="flex-1" />
        {readOnly ? null : (
          <SemesterFoot
            termId={term}
            schedule={foot.schedule}
            todos={foot.todos}
          />
        )}
      </div>
    </section>
  );
}

/**
 * AP, exam and transfer credit: one folded row over the years, "Before UMD
 * · 12 credits", that opens in place on a click (a disclosure button), and
 * opens itself while Search adds to it.
 */
function BeforeRow() {
  const { doc, summaries } = useModel();
  const nav = usePlanNav();
  const readOnly = usePlanReadOnly();
  const drop = useDrop("before");
  const { at, handlers } = readOnly ? { at: null, handlers: {} } : drop;
  // Its courses wrap in a grid, so a drop rings the row, not a line.
  const over = at !== null;
  const entries = entriesInTerm(doc, "before");
  const summary = summaries.get("before");
  const picked =
    nav.search.tab === "search" && nav.search.semester === "before";
  const [expanded, setExpanded] = useState(false);
  const open = expanded || picked;
  const listId = "before-umd-list";
  const credits = summary && summary.entries > 0 ? summary.credits : 0;
  const words =
    entries.length === 0
      ? "No credit yet"
      : `${credits} ${credits === 1 ? "credit" : "credits"}`;
  return (
    <section
      aria-labelledby="term-before"
      data-term="before"
      {...handlers}
      className={cn(
        "p-1",
        DENSE_CARD_SURFACE,
        picked && "ring-2 ring-fg dark:ring-fg",
        over && "outline-2 outline-fg outline-dashed -outline-offset-2",
      )}
    >
      {/* Named "Before UMD" like its region; the button adds its credits. */}
      <h2 aria-labelledby="term-before" className="emph-heading min-w-0">
        <WithTooltip
          label={
            open
              ? "Hide credit from before UMD"
              : "Show AP, exam and transfer credit"
          }
        >
          {/* A header row, not a button's pill: no fill at rest, open or
              shut, and the weak hover in the row's 14px corner, 4px inside
              the card's 18px (docs/RULES.md, R2 and R3). */}
          <button
            type="button"
            aria-expanded={open}
            aria-controls={listId}
            onClick={() => setExpanded(!open)}
            className={cn(
              "flex h-7 w-full min-w-0 items-center gap-2 px-2 text-left text-sm transition-colors hover:bg-hover-weak max-md:h-11",
              RADIUS.row,
            )}
          >
            <ChevronRight
              aria-hidden="true"
              className={cn(
                "size-4 shrink-0 text-muted transition-transform duration-(--dur-slow) ease-(--ease-out)",
                open && "rotate-90",
              )}
            />
            <span id="term-before" className="shrink-0 font-semibold">
              Before UMD
            </span>
            <span className="tnum min-w-0 truncate font-normal text-muted text-xs">
              · {words}
            </span>
          </button>
        </WithTooltip>
      </h2>
      <div id={listId} hidden={!open} className="px-1 pb-1">
        {entries.length > 0 ? (
          <ul
            aria-label="Before UMD courses"
            className="grid w-full grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-x-3"
          >
            {entries.map((entry) => (
              <EntryBlock key={entry.id} entry={entry} status="done" />
            ))}
          </ul>
        ) : null}
        {readOnly ? null : (
          <div className="max-w-[260px]">
            <AddButton term="before" />
          </div>
        )}
      </div>
    </section>
  );
}

/** The winter and summer a year can add: its buttons beside its name. */
function yearOpenings(
  year: number,
  columns: readonly FourYearTerm[],
): TermId[] {
  return betweenTerms(columns).filter(
    (t) => academicYearOf(t) === year && !columns.includes(t),
  );
}

/**
 * A year's winter and summer, as small real buttons beside its name (the
 * owner, Dec 9: "winter/summer should likely be a little more obvious, maybe
 * as real but small buttons next to the year name"); each opens Search
 * pointed at its term, as the year's ⋯ used to.
 */
function YearOpenings({ year, label }: { year: number; label: string }) {
  const { columns } = useModel();
  const nav = usePlanNav();
  const openings = yearOpenings(year, columns);
  if (openings.length === 0) return null;
  return (
    <div className="flex items-center gap-1.5">
      {openings.map((term) => {
        const name = fourYearTermLabel(term);
        return (
          <WithTooltip key={term} label={`Add ${name} to ${label}`}>
            <Button
              variant="outline"
              size="xs"
              aria-label={`Add ${name}`}
              onClick={() => {
                nav.go(addCourseSearch(term));
                focusSearch("column");
              }}
            >
              <Plus aria-hidden="true" />
              {name.split(" ")[0]}
            </Button>
          </WithTooltip>
        );
      })}
    </div>
  );
}

/**
 * A school year's row: a quiet label ("Year 1 · 2026–27"), sticky under the
 * bar on a phone, then its semesters as cards of equal height, two to a
 * line once the canvas has room (a year with a winter and a summer goes
 * two by two, never four across), one above another on a phone.
 */
function YearRow({ row, index }: { row: FourYearRow; index: number }) {
  const readOnly = usePlanReadOnly();
  const name = `Year ${index + 1}`;
  const years = academicYearLabel(row.year);
  return (
    <section aria-label={`${name}, ${years}`} data-year={row.year}>
      <div className="mb-1.5 flex min-h-7 items-center gap-3 px-1 max-md:sticky max-md:top-0 max-md:z-10 max-md:-mx-4 max-md:bg-bg max-md:px-4 max-md:py-1.5">
        <h2 className="emph-label tnum text-xs">
          {name} · {years}
        </h2>
        {readOnly ? null : <YearOpenings year={row.year} label={name} />}
      </div>
      <div className="grid gap-3 @xl:grid-cols-2">
        {row.terms.map((term) => (
          <TermColumn key={term} term={term} />
        ))}
      </div>
    </section>
  );
}

/** The canvas: the summary line, Before UMD, then a row per school year. */
export function Board() {
  const { columns, doc } = useModel();
  const nav = usePlanNav();
  const readOnly = usePlanReadOnly();
  const hasBefore = doc.entries.some((e) => e.term === "before");
  // A winter or summer a year's button added shows while Search adds to it,
  // though nothing's in it yet.
  const adding =
    !readOnly && nav.search.tab === "search" ? nav.search.semester : undefined;
  const open =
    adding !== undefined && betweenTerms(columns).includes(adding as TermId)
      ? adding
      : undefined;
  const rows = yearsOf(columns, open);
  const ghosts = useGhosts();
  // A semester's foot ("View schedule") turns on the term list: the
  // semesters wait for it, a moment, rather than draw a guess and take it
  // back (`useTermListSettled`).
  const termsSettled = useTermListSettled();
  if (!termsSettled)
    return <div aria-busy="true" className="@container min-h-dvh" />;
  return (
    <DepartmentColorsProvider>
      <GhostsContext.Provider value={readOnly ? null : ghosts}>
        <div className="@container space-y-6">
          <ProblemDescriptions />
          <PlanSummary />
          {/* A shared plan with no credit before UMD doesn't say "None". */}
          {readOnly && !hasBefore ? null : <BeforeRow />}
          {rows.map((row, i) => (
            <YearRow key={row.year} row={row} index={i} />
          ))}
        </div>
      </GhostsContext.Provider>
    </DepartmentColorsProvider>
  );
}
