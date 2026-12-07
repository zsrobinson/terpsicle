import { cn } from "cn";
import { ChevronRight, Plus } from "lucide-react";
import { type DragEvent, useState } from "react";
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
import { Button } from "~/ui/button";
import { TermTag } from "~/ui/term-tag";
import { WithTooltip } from "~/ui/tooltip";
import { moveEntry } from "./actions";
import { ENTRY_DRAG_TYPE, EntryBlock, ProblemDescriptions } from "./block";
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

function useDrop(term: FourYearTerm) {
  const { doc } = useModel();
  const [over, setOver] = useState(false);
  const accepts = (event: DragEvent) =>
    event.dataTransfer.types.includes(ENTRY_DRAG_TYPE);
  return {
    over,
    handlers: {
      onDragEnter: (event: DragEvent) => {
        if (accepts(event)) setOver(true);
      },
      onDragOver: (event: DragEvent) => {
        if (!accepts(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
      },
      onDragLeave: (event: DragEvent) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setOver(false);
      },
      onDrop: (event: DragEvent<HTMLElement>) => {
        setOver(false);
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
          nav.go({
            tab: "search",
            semester: term,
            ...CLOSE_DRILL,
            wildcard: undefined,
            gened: undefined,
            credits: undefined,
            level: undefined,
            q: undefined,
          });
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

/** "13 cr · GPA 3.52": the right end of a semester's header. */
function TermFigures({ term }: { term: FourYearTerm }) {
  const { summaries, termGpas } = useModel();
  const readOnly = usePlanReadOnly();
  const summary = summaries.get(term);
  if (!summary || summary.entries === 0) return null;
  // A planned term's what-if grades make its GPA the same way.
  const gpa = readOnly ? null : (termGpas.get(term)?.gpa ?? null);
  return (
    <span className="tnum ml-auto shrink-0 text-muted text-xs">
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
  const { over, handlers } = readOnly ? { over: false, handlers: {} } : drop;
  const entries = entriesInTerm(doc, term);
  const status = statusOf(term);
  const tag = termTagOf(term, tags);
  const picked = nav.search.tab === "search" && nav.search.semester === term;
  const id = `term-${term}`;
  return (
    <section
      aria-labelledby={id}
      data-term={term}
      {...handlers}
      className={cn(
        // A quiet panel holding a list, not a stack of cards. The semester
        // in progress wears Plan's hue as a 2px ring; the one Search adds
        // to is ringed in ink.
        "flex min-w-0 flex-col rounded-xl bg-panel ring-1 ring-hairline",
        status === "in-progress" && "ring-2 ring-primary",
        picked && "ring-2 ring-fg",
        over && "outline-2 outline-fg outline-dashed -outline-offset-2",
        className,
      )}
    >
      {/* Name and tag on the left, credits and GPA on the right; anything
          too wide ends in an ellipsis inside the column. */}
      <header className="flex min-w-0 items-baseline gap-2 px-3 pt-2.5 pb-1">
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
        <TermFigures term={term} />
      </header>
      <ul
        aria-label={`${fourYearTermLabel(term)} courses`}
        className="flex flex-col px-1"
      >
        {entries.map((entry) => (
          <EntryBlock key={entry.id} entry={entry} status={status} />
        ))}
      </ul>
      {readOnly ? (
        entries.length === 0 ? (
          <p className="emph-secondary px-3 pb-2.5 text-sm">No courses yet</p>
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
  const { over, handlers } = readOnly ? { over: false, handlers: {} } : drop;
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
        "rounded-xl bg-panel ring-1 ring-hairline",
        picked && "ring-2 ring-fg",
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
            <h2 className="emph-heading mb-1.5 flex items-baseline gap-2 px-1 text-base">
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
