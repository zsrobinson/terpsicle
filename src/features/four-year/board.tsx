import { cn } from "cn";
import { ChevronRight, MoreHorizontal, Plus } from "lucide-react";
import { type DragEvent, type ReactNode, useState } from "react";
import { termTagOf } from "~/core/catalog/term-tag";
import { columnCredits } from "~/core/four-year/credits";
import { formatPlanGpa } from "~/core/four-year/gpa";
import {
  academicYearLabel,
  academicYearOf,
  entriesInTerm,
  fourYearTermLabel,
} from "~/core/four-year/terms";
import type { FourYearTerm, FourYearTermStatus } from "~/core/schema/four-year";
import {
  ActionContextMenu,
  ActionMenu,
  ActionMenuItem,
  ActionMenuSeparator,
} from "~/ui/action-menu";
import { Button } from "~/ui/button";
import { CARD_SURFACE } from "~/ui/card";
import { TermTag } from "~/ui/term-tag";
import { WithTooltip } from "~/ui/tooltip";
import { moveEntry, removeGrades } from "./actions";
import {
  draggingEntryId,
  ENTRY_DRAG_TYPE,
  EntryBlock,
  ProblemDescriptions,
} from "./block";
import { ViewSchedule, ViewTodos } from "./column-links";
import { DepartmentColorsProvider } from "./department-colors";
import { CLOSE_DRILL, useModel, usePlanNav, usePlanReadOnly } from "./model";
import { focusSearch } from "./search-panel";
import { PlanSummary } from "./summary";

// The semesters (V3 §2.13), the workbench's canvas, laid out as a four-year
// spreadsheet (layout A): the summary line, "Before UMD" folded to a line,
// then one school year to a row, its fall and spring (and any summer or
// winter) side by side, each a quiet list of one line per course. Phone:
// the same board, stacked, one semester at a time (it stacks on its own
// below 36rem; docs/design/hybrid.md §2).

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
  return (
    <WithTooltip label={label}>
      <Button
        variant="ghost"
        size="sm"
        aria-label={label}
        data-add-course=""
        onClick={() => {
          nav.go(addCourseSearch(term));
          focusSearch("column");
        }}
        className="w-full justify-start px-2 font-normal text-muted hover:text-fg"
      >
        <Plus aria-hidden="true" />
        Add a course
      </Button>
    </WithTooltip>
  );
}

/** Where a drop would land: a line between two rows, in ink. */
function DropLine() {
  return (
    <li
      aria-hidden="true"
      data-testid="drop-line"
      className="pointer-events-none mx-2 h-0.5 rounded-full bg-fg"
    />
  );
}

/** A semester's own items: on its ⋯ button and a right click on it. */
function SemesterMenuItems({ term }: { term: FourYearTerm }) {
  const { doc } = useModel();
  const nav = usePlanNav();
  const graded = entriesInTerm(doc, term).some((e) => doc.grades[e.id]);
  return (
    <>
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
          className="-my-1 size-6 shrink-0 self-center"
        >
          <MoreHorizontal aria-hidden="true" />
        </Button>
      }
    >
      <SemesterMenuItems term={term} />
    </ActionMenu>
  );
}

/** "13 cr · GPA 3.52": the right end of a semester's header. */
function TermFigures({ term }: { term: FourYearTerm }) {
  const { summaries, termGpas } = useModel();
  const readOnly = usePlanReadOnly();
  const summary = summaries.get(term);
  if (!summary || summary.entries === 0) return null;
  // A planned term's what-if grades make its GPA the same way.
  const gpa = readOnly ? null : (termGpas.get(term)?.gpa ?? null);
  return (
    <span className="tnum shrink-0 text-muted text-xs">
      {columnCredits(summary)}
      {gpa === null ? null : (
        <>
          {" · GPA "}
          <span data-private="" data-testid="term-gpa">
            {formatPlanGpa(gpa)}
          </span>
        </>
      )}
    </span>
  );
}

/** One semester: its header, a line per course and "Add a course". */
export function TermColumn({
  term,
  className,
  heading: Heading = "h3",
}: {
  term: FourYearTerm;
  className?: string;
  /** h3 under a year's heading on desktop; h2 alone on a phone. */
  heading?: "h2" | "h3";
}) {
  const { doc, statusOf, handoffTerm, tags } = useModel();
  const nav = usePlanNav();
  const readOnly = usePlanReadOnly();
  const drop = useDrop(term);
  const { at, handlers } = readOnly ? { at: null, handlers: {} } : drop;
  const entries = entriesInTerm(doc, term);
  const status = statusOf(term);
  const tag = termTagOf(term, tags);
  const picked = nav.search.tab === "search" && nav.search.semester === term;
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
  // The header is the semester's own: a right click there opens its menu
  // (one on a course opens the course's).
  const header = (
    <header className="flex min-w-0 items-baseline gap-2 px-3 pt-3 pb-1">
      <Heading id={id} className="emph-heading min-w-0 truncate">
        {fourYearTermLabel(term)}
      </Heading>
      {tag ? (
        // Now and Next, as every product tags them; the status says the rest.
        <TermTag tag={tag} className="self-center" />
      ) : status === "done" && entries.length === 0 ? null : (
        // A past semester with nothing in it isn't "Done": the name is enough.
        <span className="min-w-0 truncate text-muted text-xs">
          {STATUS_WORDS[status]}
        </span>
      )}
      {/* Credits, GPA and the ⋯ at the right end, the figures or not. */}
      <span className="flex-1" />
      <TermFigures term={term} />
      {readOnly ? null : <SemesterMenu term={term} />}
    </header>
  );
  return (
    <section
      aria-labelledby={id}
      data-term={term}
      {...handlers}
      className={cn(
        // Rhea's card holding a list. The semester in progress wears
        // Plan's hue as a 2px ring; the one Search adds to is ringed in ink.
        "flex min-w-0 flex-col p-1",
        CARD_SURFACE,
        status === "in-progress" && "ring-2 ring-primary dark:ring-primary",
        picked && "ring-2 ring-fg dark:ring-fg",
        className,
      )}
    >
      {/* Name and tag on the left, credits and GPA on the right; anything
          too wide ends in an ellipsis inside the column. */}
      {readOnly ? (
        header
      ) : (
        <ActionContextMenu target={header} title={fourYearTermLabel(term)}>
          <SemesterMenuItems term={term} />
        </ActionContextMenu>
      )}
      <ul
        aria-label={`${fourYearTermLabel(term)} courses`}
        className="flex flex-col px-1"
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
        <>
          <div className="px-1 pb-1">
            <AddButton term={term} />
          </div>
          {/* The links at the foot line up across a year's semesters. */}
          <div className="flex-1" />
          {term === handoffTerm ? <ViewSchedule termId={term} /> : null}
          {status === "in-progress" ? <ViewTodos /> : null}
        </>
      )}
    </section>
  );
}

/**
 * AP, exam and transfer credit, across the top: one line once it has
 * some ("Before UMD · 12 credits · AP, exam and transfer"), opened in
 * place by its button. Empty in your own plan, it stays open, so its "Add
 * a course" is there.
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
  const folds = entries.length > 0;
  const open = !folds ? !readOnly : expanded;
  const listId = "before-umd-list";
  const credits = summary && summary.entries > 0 ? summary.credits : 0;
  return (
    <section
      aria-labelledby="term-before"
      data-term="before"
      {...handlers}
      className={cn(
        "p-1",
        CARD_SURFACE,
        picked && "ring-2 ring-fg dark:ring-fg",
        over && "outline-2 outline-fg outline-dashed -outline-offset-2",
      )}
    >
      <header className="flex min-w-0 items-center px-1 py-1">
        {folds ? (
          // The whole line is the button: its words say what's folded.
          <h2 className="emph-heading min-w-0 flex-1">
            <WithTooltip
              label={
                expanded
                  ? "Hide credit from before UMD"
                  : "Show credit from before UMD"
              }
            >
              <Button
                variant="ghost"
                size="sm"
                aria-expanded={expanded}
                aria-controls={listId}
                onClick={() => setExpanded((was) => !was)}
                className="w-full min-w-0 justify-start gap-2 px-2"
              >
                <ChevronRight
                  aria-hidden="true"
                  className={cn("text-muted", expanded && "rotate-90")}
                />
                <span id="term-before" className="shrink-0 font-semibold">
                  Before UMD
                </span>
                <span className="tnum min-w-0 truncate font-normal text-muted text-xs">
                  {credits} {credits === 1 ? "credit" : "credits"} · AP, exam
                  and transfer
                </span>
              </Button>
            </WithTooltip>
          </h2>
        ) : (
          <>
            <h2 id="term-before" className="emph-heading shrink-0 px-2 py-1">
              Before UMD
            </h2>
            <span className="min-w-0 truncate text-muted text-xs">
              AP, exam and transfer
            </span>
          </>
        )}
      </header>
      {open ? (
        <div id={listId} className="px-1 pb-1">
          {folds ? (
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
      ) : (
        // Folded, the list's id still names something for aria-controls.
        <div id={listId} hidden />
      )}
    </section>
  );
}

// A year's semesters side by side, or stacked in a narrow canvas (a tablet,
// with the sidebar open). Every year has the canvas's whole width, a row
// of a four-year spreadsheet; in a canvas too narrow for a winter and a
// summer beside its fall and spring, they go two to a line.
function yearTerms(terms: number): string {
  if (terms >= 4) return "@xl:grid-cols-2 @3xl:grid-cols-4";
  if (terms === 3) return "@xl:grid-cols-2 @3xl:grid-cols-3";
  return "@xl:auto-cols-[minmax(0,1fr)] @xl:grid-flow-col";
}

/** Desktop: every semester at once. */
export function Board() {
  const { columns, doc } = useModel();
  const readOnly = usePlanReadOnly();
  const hasBefore = doc.entries.some((e) => e.term === "before");
  const years = new Map<number, FourYearTerm[]>();
  for (const term of columns) {
    if (term === "before") continue;
    const year = academicYearOf(term);
    years.set(year, [...(years.get(year) ?? []), term]);
  }
  const ordered = [...years.entries()].sort(([a], [b]) => a - b);
  return (
    <DepartmentColorsProvider>
      <div className="@container space-y-4">
        <ProblemDescriptions />
        <PlanSummary />
        {/* A shared plan with no credit before UMD doesn't say "None". */}
        {readOnly && !hasBefore ? null : <BeforeRow />}
        {ordered.map(([year, terms], i) => (
          <section
            key={year}
            aria-label={`Year ${i + 1}, ${academicYearLabel(year)}`}
          >
            <h2 className="emph-heading mb-1.5 flex items-baseline gap-2 px-1 text-sm">
              <span>Year {i + 1}</span>
              <span className="emph-meta">{academicYearLabel(year)}</span>
            </h2>
            <div className={cn("grid gap-2", yearTerms(terms.length))}>
              {terms.map((term) => (
                <TermColumn key={term} term={term} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </DepartmentColorsProvider>
  );
}
