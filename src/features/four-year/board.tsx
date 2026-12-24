import { cn } from "cn";
import { Info, MoreHorizontal, Plus } from "lucide-react";
import {
  type CSSProperties,
  memo,
  type ReactNode,
  useRef,
  useState,
} from "react";
import {
  BEFORE_COLUMNS,
  GROUP_HEADING,
  SEMESTER_GROUPS,
  SemestersSkeleton,
  TERM_CARD,
  TERM_HEADER,
  TERM_ROW,
  YEAR_GRID,
  YEAR_HEADING,
} from "~/components/workbench/semesters-skeleton";
import { termTagOf } from "~/core/catalog/term-tag";
import { columnCreditsLabel, creditsKnown } from "~/core/four-year/credits";
import { slotShift, slotWhileDragging } from "~/core/four-year/drop-slot";
import { formatPlanGpa } from "~/core/four-year/gpa";
import { gradesShown } from "~/core/four-year/loading-shape";
import {
  academicYearLabel,
  academicYearOf,
  betweenTerms,
  entriesInTerm,
  type FourYearRow,
  fourYearTermLabel,
  isSemester,
  yearsOf,
} from "~/core/four-year/terms";
import type { TermId } from "~/core/schema";
import type { FourYearTerm } from "~/core/schema/four-year";
import { dropOwedFocus } from "~/lib/focus-once-drawn";
import {
  ActionContextMenu,
  ActionMenu,
  ActionMenuItem,
  ActionMenuSeparator,
} from "~/ui/action-menu";
import { Button } from "~/ui/button";
import { DENSE_CARD_SURFACE } from "~/ui/card";
import { Digits } from "~/ui/digits";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { ROW_ENTER, ROW_YIELD } from "~/ui/list-row";
import { RADIUS } from "~/ui/radius";
import { ROW_GAP } from "~/ui/row-gap";
import { Skeleton } from "~/ui/skeleton";
import { TermTag } from "~/ui/term-tag";
import { WithTooltip } from "~/ui/tooltip";
import { removeGrades, setGrade } from "./actions";
import {
  EntryBlock,
  focusGrade,
  gradeControl,
  ProblemDescriptions,
} from "./block";
import {
  TermLinkButton,
  TermLinkItems,
  type TermLinks,
  useTermLinks,
} from "./column-links";
import { useTermListSettled } from "./data";
import { type DropState, useDrag, useDrop } from "./drag";
import { GradePicker } from "./grade-picker";
import { CLOSE_DRILL, useModel, usePlanNav, usePlanReadOnly } from "./model";
import { ScheduleLine, useGaps } from "./schedule-line";
import { focusSearch } from "./search-focus";

// The four-year grid, the workbench's canvas: "Before UMD", then a group per
// school year, each a quiet heading over its semesters as cards. A semester
// is a card whatever its season; a winter or summer stands under the fall or
// spring it follows. One column on a phone or beside a wide sidebar.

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

/** Opens Search on a semester, its field focused. */
function useAddCourse() {
  const nav = usePlanNav();
  return (term: FourYearTerm) => {
    nav.go(addCourseSearch(term));
    focusSearch("column");
  };
}

/** The last row of every list: a row like the courses', muted until it's pointed at. */
function AddButton({
  term,
  className,
}: {
  term: FourYearTerm;
  className?: string;
}) {
  const nav = usePlanNav();
  const add = useAddCourse();
  // Search is adding to this semester: the row wears the selected look. Not
  // while it picks for a placeholder, whose own row does.
  const picked =
    nav.search.tab === "search" &&
    nav.search.semester === term &&
    nav.search.wildcard === undefined;
  const before = term === "before";
  return (
    <button
      type="button"
      aria-label={
        before
          ? "Add credit from before UMD"
          : `Add a course to ${fourYearTermLabel(term)}`
      }
      data-add-course=""
      data-state={picked ? "current" : undefined}
      onClick={() => add(term)}
      className={cn(
        "flex h-8 w-full items-center gap-2 px-2 text-left text-sm outline-offset-0 print:hidden transition-[color,opacity] hover:text-fg max-md:h-11 [&_svg]:size-4 [&_svg]:shrink-0",
        picked ? "bg-hover-weak font-medium text-fg" : "text-muted",
        RADIUS.row,
        className,
      )}
    >
      <Plus aria-hidden="true" />
      {before ? "Add credit" : "Add a course"}
    </button>
  );
}

/** Where a drop would land: a line across the slot the other rows opened. */
function DropLine({ drop }: { drop: Extract<DropState, { kind: "slot" }> }) {
  const { x, y } = slotShift(0, drop.at, drop.grid);
  return (
    <li
      aria-hidden="true"
      data-testid="drop-line"
      className="pointer-events-none absolute top-0 left-0 flex h-8 items-center px-2 max-md:h-11"
      style={{
        width: `${100 / drop.grid.columns}%`,
        transform: `translate(${x}px, ${y}px)`,
      }}
    >
      <span className={cn("h-0.5 w-full bg-primary", RADIUS.mark)} />
    </li>
  );
}

/**
 * A semester's courses, then "Add a course". While something's dragged over
 * them the rows slide to open its slot, and the last takes the room of "Add
 * a course", so the card never changes height.
 */
function TermList({
  term,
  drop,
  columns = false,
}: {
  term: FourYearTerm;
  drop: DropState | null;
  /** Two to a line where there's room: Before UMD, as wide as a year. */
  columns?: boolean;
}) {
  const { doc, statusOf } = useModel();
  const readOnly = usePlanReadOnly();
  const draggedId = useDrag((s) => s.id);
  const entries = entriesInTerm(doc, term);
  const status = term === "before" ? "done" : statusOf(term);
  const slot = drop?.kind === "slot" ? drop : null;
  const at = entries.findIndex((e) => e.id === draggedId);
  const source = at === -1 ? null : at;
  // One grade picker for the list, after it: a popover's own marker can't
  // stand among a list's items. The course stays named as it closes.
  const [grading, setGrading] = useState<{ id: string; open: boolean }>();
  const anchor = useRef<HTMLElement>(null);
  const graded = entries.find((e) => e.id === grading?.id);
  const placeOf = (index: number): CSSProperties | undefined => {
    if (!slot) return undefined;
    const to = slotWhileDragging(index, slot.at, source);
    const { x, y } = slotShift(index, to, slot.grid);
    return x === 0 && y === 0
      ? undefined
      : { transform: `translate(${x}px, ${y}px)` };
  };
  return (
    <div className={cn(GLIDE_GROUP, "flex flex-col")}>
      {/* The drag's own fill is the semester's: no hover fill under it. */}
      <GlideFill className={draggedId ? "invisible" : undefined} />
      {entries.length > 0 || !readOnly ? (
        <ul
          aria-label={`${fourYearTermLabel(term)} courses`}
          className={cn("relative", columns && BEFORE_COLUMNS)}
        >
          {entries.map((entry, index) => (
            <EntryBlock
              key={entry.id}
              entry={entry}
              status={status}
              grading={grading?.open === true && grading.id === entry.id}
              onGrade={(by) => {
                dropOwedFocus();
                anchor.current = by;
                setGrading((was) => ({
                  id: entry.id,
                  open: !(was?.open && was.id === entry.id),
                }));
              }}
              style={placeOf(index)}
              className={cn(
                // Only while a drag is on: once it lands, the rows are
                // already where the new order puts them.
                draggedId &&
                  "transition-[transform,opacity] duration-(--dur-base) ease-out",
                entry.id === draggedId && (slot ? "opacity-0" : "opacity-40"),
              )}
            />
          ))}
          {slot ? <DropLine drop={slot} /> : null}
        </ul>
      ) : (
        <p className={cn("emph-secondary", TERM_ROW, ROW_GAP)}>
          No courses yet
        </p>
      )}
      {grading && graded?.kind === "course" && !readOnly ? (
        <GradePicker
          course={graded.code}
          grade={doc.grades[graded.id] ?? null}
          open={grading.open}
          onOpenChange={(open) => setGrading({ id: graded.id, open })}
          onPick={(grade) => {
            setGrade(doc, graded, grade);
            focusGrade(graded.id);
          }}
          anchor={anchor}
          focusBack={() => gradeControl(graded.id)}
        />
      ) : null}
      {readOnly ? null : drop?.kind === "refused" ? (
        <p className="emph-secondary flex h-8 items-center gap-2 px-2 text-sm max-md:h-11">
          <Info aria-hidden="true" className="size-4 shrink-0" />
          <span className="min-w-0 truncate">
            This credit stays in Before UMD
          </span>
        </p>
      ) : (
        <AddButton
          term={term}
          className={slot && source === null ? "opacity-0" : undefined}
        />
      )}
    </div>
  );
}

/** A semester's own items: on its ⋯ button and a right click on its header. */
function SemesterMenuItems({
  term,
  links,
}: {
  term: TermId;
  links: TermLinks;
}) {
  const { doc } = useModel();
  const add = useAddCourse();
  const graded = entriesInTerm(doc, term).some((e) => doc.grades[e.id]);
  return (
    <>
      <ActionMenuItem
        icon={<Plus aria-hidden="true" />}
        onSelect={() => add(term)}
      >
        Add a course
      </ActionMenuItem>
      {links.schedule || links.todos ? (
        <>
          <ActionMenuSeparator />
          <TermLinkItems termId={term} links={links} />
        </>
      ) : null}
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

function SemesterMenu({ term, links }: { term: TermId; links: TermLinks }) {
  const label = fourYearTermLabel(term);
  return (
    <ActionMenu
      title={label}
      tooltip={`Add to or change ${label}`}
      align="end"
      className="w-[220px]"
      trigger={
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`${label} options`}
          className="size-6 text-muted"
        >
          <MoreHorizontal aria-hidden="true" />
        </Button>
      }
    >
      <SemesterMenuItems term={term} links={links} />
    </ActionMenu>
  );
}

/**
 * "14 credits · 3.82 GPA": the GPA once a course in it has a letter grade,
 * never on a shared plan, in ink or muted as its rows' grades are (a later
 * semester's is a what-if). The credits are a bar while a course waits on its
 * department, which would count 0; one that failed to load ends the wait,
 * with no total.
 */
function TermFacts({
  term,
  tagged = false,
  className,
}: {
  term: FourYearTerm;
  /** Beside a Now or Next tag, which leaves the narrowest card less room. */
  tagged?: boolean;
  className?: string;
}) {
  const { doc, lookup, summaries, deptsFailed, termGpas, statusOf } =
    useModel();
  const readOnly = usePlanReadOnly();
  const summary = summaries.get(term);
  if (!summary || summary.entries === 0) return null;
  const entries = entriesInTerm(doc, term);
  // Until every course has its credits, a GPA would weigh them wrong.
  const known = creditsKnown(entries, lookup);
  const gpa = readOnly || !known ? null : (termGpas.get(term)?.gpa ?? null);
  const words = columnCreditsLabel(summary);
  const planned = term !== "before" && statusOf(term) === "planned";
  const unit = words.indexOf("cr");
  return (
    <span
      data-term-facts=""
      className={cn(
        "emph-secondary shrink-0 text-sm @max-[17rem]/card:text-xs",
        className,
      )}
    >
      {known ? (
        <>
          <Digits text={gpa === null ? words : words.slice(0, unit)} />
          {gpa === null ? null : (
            // With a GPA beside it, a narrow card's "credits" is drawn as
            // "cr", as a semester's total is in menus, and still said whole.
            <>
              <span className="@max-[21.5rem]/card:sr-only">
                {words.slice(unit)}
              </span>
              <span
                aria-hidden="true"
                className="hidden @max-[21.5rem]/card:inline"
              >
                cr
              </span>
            </>
          )}
        </>
      ) : creditsKnown(entries, lookup, deptsFailed) ? (
        "– credits"
      ) : (
        <Skeleton
          data-term-credits-skeleton=""
          className="inline-block h-3 w-16 align-middle"
        />
      )}
      {gpa === null ? null : (
        <span className="tnum">
          {" · "}
          <span
            data-private=""
            data-testid="term-gpa"
            className={planned ? undefined : "font-medium text-fg"}
          >
            <Digits text={formatPlanGpa(gpa)} />
          </span>
          <span className={tagged ? "@max-[19.5rem]/card:sr-only" : undefined}>
            {" GPA"}
          </span>
        </span>
      )}
    </span>
  );
}

const NO_LINKS: TermLinks = { schedule: false, todos: false };

/**
 * One semester: its name, its tag (Now, Next), its credits and its GPA over a
 * row per course and "Add a course". The Now term's hairline is a step stronger.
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
  const { statusOf, tags, termGpas } = useModel();
  const readOnly = usePlanReadOnly();
  const { over, handlers } = useDrop(term);
  const tag = termTagOf(term, tags);
  const found = useTermLinks(term, {
    now: tag === "now",
    next: tag === "next",
  });
  const links = readOnly ? NO_LINKS : found;
  const gap = useGaps().get(term);
  const graded = (termGpas.get(term)?.gpa ?? null) !== null;
  const now = statusOf(term) === "in-progress";
  const id = `term-${term}`;
  const label = fourYearTermLabel(term);
  // A right click on the header opens the semester's menu (one on a course
  // opens the course's).
  const header = (
    // A card too narrow for its name and the rest side by side (a phone with
    // large text): the tag and the facts go under the name, which stays whole,
    // and the ⋯ stays at the first line's end.
    <header
      className={cn(
        "group/row relative",
        TERM_HEADER,
        "@max-[13rem]/card:h-auto @max-[13rem]/card:min-h-11 @max-[13rem]/card:flex-wrap @max-[13rem]/card:py-1",
        !readOnly && "@max-[13rem]/card:pr-8",
      )}
    >
      <Heading
        id={id}
        className="emph-heading min-w-0 truncate text-base @max-[17rem]/card:text-sm"
      >
        {label}
      </Heading>
      <TermTag tag={tag} />
      {/* Beside the tag, not the facts: they slide left as the ⋯ comes in. */}
      {tag && !readOnly ? (
        <span
          className={cn(
            "-ml-1 flex shrink-0 print:hidden",
            // The semester's ⋯ has it too, where the rest needs the room.
            graded ? "@max-sm/card:hidden" : "@max-[19.5rem]/card:hidden",
          )}
        >
          <TermLinkButton termId={term} links={links} />
        </span>
      ) : null}
      <TermFacts
        term={term}
        tagged={tag !== null}
        className={cn(
          "ml-auto @max-[13rem]/card:ml-0",
          // Under the name, the header's own room keeps it clear of the ⋯.
          !readOnly &&
            "pointer-coarse:pr-8 print:pointer-coarse:pr-0 @max-[13rem]/card:pointer-coarse:pr-0",
          // The slide's own 24px, held free to its left: the name is cut
          // short before the credits could reach what's beside them.
          !readOnly && cn("pointer-fine:pl-6", ROW_YIELD),
        )}
      />
      {readOnly ? null : (
        <div
          className={cn(
            "absolute right-1 z-10 @max-[13rem]/card:top-1 @max-[13rem]/card:right-0",
            ROW_ENTER,
          )}
        >
          <SemesterMenu term={term} links={links} />
        </div>
      )}
    </header>
  );
  return (
    <section
      aria-labelledby={id}
      data-term={term}
      data-now={now ? "" : undefined}
      {...(readOnly ? {} : handlers)}
      className={cn(
        "transition-colors",
        TERM_CARD,
        now && "ring-hairline-strong",
        over?.kind === "slot" && "bg-hover-weak",
        className,
      )}
    >
      {readOnly ? (
        header
      ) : (
        <ActionContextMenu target={header} title={label}>
          <SemesterMenuItems term={term} links={links} />
        </ActionContextMenu>
      )}
      <TermList term={term} drop={readOnly ? null : over} />
      {gap ? <ScheduleLine term={term} gap={gap} /> : null}
    </section>
  );
}

/** A group's heading: a school year's, and Before UMD's. */
function GroupHeading({
  id,
  name,
  detail,
  className = GROUP_HEADING,
  children,
}: {
  id?: string;
  name: string;
  detail: string;
  className?: string;
  /** At its right end. */
  children?: ReactNode;
}) {
  // With large text on a phone, what's at its right end goes under the name
  // rather than off the side: a year's Winter and Summer.
  return (
    <div className={cn(className, "@max-[17rem]:flex-wrap")}>
      <h2 id={id} className="emph-label shrink-0 text-sm">
        {name}
      </h2>
      <span className="emph-secondary tnum min-w-0 flex-1 truncate text-sm @max-[17rem]:basis-auto">
        {detail}
      </span>
      {children}
    </div>
  );
}

/** AP, exam and transfer credit: a group of one card, as wide as a year. */
function BeforeGroup() {
  const readOnly = usePlanReadOnly();
  const { over, handlers } = useDrop("before");
  return (
    <section
      aria-labelledby="term-before"
      data-term="before"
      {...(readOnly ? {} : handlers)}
    >
      <GroupHeading
        id="term-before"
        name="Before UMD"
        detail="AP, transfer and other credit"
      >
        <TermFacts term="before" />
      </GroupHeading>
      <div
        className={cn(
          "p-1 transition-colors",
          DENSE_CARD_SURFACE,
          over?.kind === "slot" && "bg-hover-weak",
        )}
      >
        <TermList term="before" drop={readOnly ? null : over} columns />
      </div>
    </section>
  );
}

/**
 * The winter and summer a year doesn't have yet, as small buttons at the end
 * of its heading (the owner, Dec 9); each opens Search on its term.
 */
function YearOpenings({ year, label }: { year: number; label: string }) {
  const { columns } = useModel();
  const add = useAddCourse();
  const openings = betweenTerms(columns).filter(
    (t) => academicYearOf(t) === year,
  );
  return openings.map((term) => {
    const name = fourYearTermLabel(term);
    return (
      <WithTooltip key={term} label={`Add ${name} to ${label}`}>
        <Button
          variant="ghost"
          size="sm"
          aria-label={`Add ${name}`}
          onClick={() => add(term)}
          className="px-2 text-muted print:hidden"
        >
          <Plus aria-hidden="true" />
          {name.split(" ")[0]}
        </Button>
      </WithTooltip>
    );
  });
}

/**
 * Where a term stands in a year drawn two to a line: a winter under its
 * fall and a summer under its spring, whichever of them the year has.
 */
const PLACES: Readonly<Record<string, string>> = {
  "08": "@lg:col-start-1 @lg:row-start-1",
  "12": "@lg:col-start-1 @lg:row-start-2",
  "01": "@lg:col-start-2 @lg:row-start-1",
  "05": "@lg:col-start-2 @lg:row-start-2",
};

/** A plan that starts in a spring has years with one semester, in order. */
function gridPlace(row: FourYearRow, term: TermId): string | undefined {
  return row.terms.filter(isSemester).length === 2
    ? PLACES[term.slice(4)]
    : undefined;
}

function YearGroup({ row, index }: { row: FourYearRow; index: number }) {
  const readOnly = usePlanReadOnly();
  const name = `Year ${index + 1}`;
  const years = academicYearLabel(row.year);
  return (
    <section aria-label={`${name}, ${years}`} data-year={row.year}>
      <GroupHeading
        name={name}
        detail={years}
        className={readOnly ? undefined : YEAR_HEADING}
      >
        {readOnly ? null : <YearOpenings year={row.year} label={name} />}
      </GroupHeading>
      <div className={YEAR_GRID}>
        {row.terms.map((term) => (
          <TermColumn key={term} term={term} className={gridPlace(row, term)} />
        ))}
      </div>
    </section>
  );
}

/**
 * Before UMD, then a group per school year. Memoized: eight semesters and a menu for each course, so it draws when the
 * plan or the place does, not with every state the page around it keeps.
 */
export const Board = memo(function Board() {
  const { columns, doc, statusOf } = useModel();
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
  const years = yearsOf(columns, open);
  // A shared plan with no credit before UMD doesn't say so.
  const showBefore = !readOnly || hasBefore;
  // A semester's link to Schedule turns on the term list: the semesters
  // wait for it, a moment, as their own cards loading, rather than draw a
  // guess and take it back.
  const termsSettled = useTermListSettled();
  const gaps = useGaps();
  if (!termsSettled) {
    // A shared semester with no courses says so, in one row; the line about
    // a semester's schedule is one more.
    const rows = (term: FourYearTerm) =>
      Math.max(entriesInTerm(doc, term).length, readOnly ? 1 : 0) +
      (gaps.has(term) ? 1 : 0);
    return (
      <div
        role="status"
        aria-label={
          readOnly ? "Loading the semesters" : "Loading your semesters"
        }
      >
        <SemestersSkeleton
          before={showBefore ? rows("before") : null}
          add={!readOnly}
          years={years.map((row) => ({
            key: row.year,
            terms: row.terms.map((term) => ({
              key: term,
              courses: rows(term),
              grades: readOnly ? 0 : gradesShown(doc, term, statusOf),
              className: gridPlace(row, term),
            })),
          }))}
        />
      </div>
    );
  }
  return (
    <div className={SEMESTER_GROUPS}>
      <ProblemDescriptions />
      {showBefore ? <BeforeGroup /> : null}
      {years.map((row, i) => (
        <YearGroup key={row.year} row={row} index={i} />
      ))}
    </div>
  );
});
