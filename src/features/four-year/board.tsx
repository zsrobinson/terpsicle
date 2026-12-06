import { cn } from "cn";
import { Plus } from "lucide-react";
import { type DragEvent, useState } from "react";
import { termTagOf } from "~/core/catalog/term-tag";
import { columnLabel } from "~/core/four-year/credits";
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
import { CLOSE_DRILL, useModel, usePlanNav, usePlanReadOnly } from "./model";
import { focusSearch } from "./search-panel";

// The semesters (V3 §2.13), the workbench's canvas. Desktop: "Before UMD"
// across the top, then each school year's fall and spring (and any summer
// or winter) side by side, two years to a row when the canvas is wide.
// Phone: the same board, stacked, one card per semester (it stacks on its
// own below 36rem; docs/design/hybrid.md §2), under the credits card.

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

function AddButton({
  term,
  compact = false,
}: {
  term: FourYearTerm;
  compact?: boolean;
}) {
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
        className={cn(
          "w-full justify-start px-2 font-medium text-muted hover:text-fg",
          compact && "w-auto",
        )}
      >
        <Plus aria-hidden="true" />
        {/* Before UMD's header already says what goes in it. */}
        Add a course
      </Button>
    </WithTooltip>
  );
}

/** One semester: its header, its blocks and "Add a course". */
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
  const { doc, statusOf, summaries, handoffTerm, tags } = useModel();
  const nav = usePlanNav();
  const readOnly = usePlanReadOnly();
  const drop = useDrop(term);
  const { over, handlers } = readOnly ? { over: false, handlers: {} } : drop;
  const entries = entriesInTerm(doc, term);
  const status = statusOf(term);
  const tag = termTagOf(term, tags);
  const summary = summaries.get(term);
  const picked = nav.search.tab === "search" && nav.search.semester === term;
  const id = `term-${term}`;
  return (
    <section
      aria-labelledby={id}
      data-term={term}
      {...handlers}
      className={cn(
        // A Rhea card on the canvas (docs/design/hybrid.md §1). The
        // semester in progress wears Plan's hue as a 2px ring, not a fill:
        // a whole column of green-900 was a heavy olive block in the dark
        // theme (QA P6). The one Search adds to is ringed in ink.
        "flex min-w-0 flex-col rounded-2xl bg-panel ring-1 ring-hairline",
        status === "in-progress" && "ring-2 ring-primary",
        picked && "ring-2 ring-fg",
        over && "outline-2 outline-fg outline-dashed -outline-offset-2",
        className,
      )}
    >
      {/* When the column is too narrow for one line, the counts wrap under
          the name whole, and anything still too wide ends in an ellipsis
          inside the column, never across its border. */}
      <header className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 px-2 pt-2 pb-1.5">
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
        <span className="tnum ml-auto min-w-0 truncate text-muted text-xs">
          {summary && summary.entries > 0 ? columnLabel(summary) : null}
        </span>
      </header>
      <ul
        aria-label={`${fourYearTermLabel(term)} courses`}
        className="flex flex-col gap-1 px-1.5"
      >
        {entries.map((entry) => (
          <EntryBlock key={entry.id} entry={entry} status={status} />
        ))}
      </ul>
      {/* "Add a course" follows the last course, as on a board of cards,
          and the links at the foot line up across a year's semesters. */}
      {readOnly ? (
        entries.length === 0 ? (
          <p className="emph-secondary px-2 pb-2 text-sm">No courses yet</p>
        ) : (
          <div className="pb-1.5" />
        )
      ) : (
        <>
          <div className="p-1.5 pt-1">
            <AddButton term={term} />
          </div>
          <div className="flex-1" />
          {term === handoffTerm ? <ViewSchedule termId={term} /> : null}
          {status === "in-progress" ? <ViewTodos /> : null}
        </>
      )}
    </section>
  );
}

/** AP, exam and transfer credit, across the top. */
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
  return (
    <section
      aria-labelledby="term-before"
      data-term="before"
      {...handlers}
      className={cn(
        "rounded-2xl bg-panel ring-1 ring-hairline",
        picked && "ring-2 ring-fg",
        over && "outline-2 outline-fg outline-dashed -outline-offset-2",
      )}
    >
      <header className="flex items-baseline gap-2 px-2 pt-2 pb-1.5">
        <h2 id="term-before" className="emph-heading">
          Before UMD
        </h2>
        <span className="text-muted text-xs">AP, exam and transfer credit</span>
        <span className="tnum ml-auto text-muted text-xs">
          {summary && summary.entries > 0 ? columnLabel(summary) : null}
        </span>
      </header>
      {/* "Add a course" under the courses, as in every semester, rather
          than beside them once there are some. */}
      <div className="flex flex-col items-start gap-1 px-1.5 pb-1.5">
        {entries.length > 0 ? (
          <ul
            aria-label="Before UMD courses"
            className="grid w-full grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-1"
          >
            {entries.map((entry) => (
              <EntryBlock key={entry.id} entry={entry} status="done" />
            ))}
          </ul>
        ) : readOnly ? (
          <p className="emph-secondary px-0.5 pb-0.5 text-sm">None</p>
        ) : null}
        {readOnly ? null : <AddButton term="before" compact />}
      </div>
    </section>
  );
}

// A year's semesters side by side, or stacked in a narrow canvas (a tablet,
// with the sidebar open). A year with a winter or a summer takes the whole
// row where two years would share one, so its columns are about as wide as
// every other year's; in a canvas too narrow for all of them in a line, its
// semesters go two to a line. Squeezed into half a row, four columns
// truncated every title and pushed the header's counts into the next one.
function yearLayout(terms: number): { year?: string; terms: string } {
  if (terms >= 4)
    return {
      year: "@4xl:col-span-2",
      terms: "@xl:grid-cols-2 @3xl:grid-cols-4",
    };
  if (terms === 3)
    return {
      year: "@4xl:col-span-2",
      terms: "@xl:grid-cols-2 @3xl:grid-cols-3",
    };
  return { terms: "@xl:auto-cols-[minmax(0,1fr)] @xl:grid-flow-col" };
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
    <div className="@container space-y-3">
      <ProblemDescriptions />
      {/* A shared plan with no credit before UMD doesn't say "None". */}
      {readOnly && !hasBefore ? null : <BeforeRow />}
      <div className="grid gap-x-3 gap-y-4 @4xl:grid-cols-2">
        {ordered.map(([year, terms], i) => {
          const layout = yearLayout(terms.length);
          return (
            <section
              key={year}
              aria-label={`Year ${i + 1}, ${academicYearLabel(year)}`}
              className={layout.year}
            >
              <h2 className="emph-heading mb-1.5 flex items-baseline gap-2 text-base">
                <span>Year {i + 1}</span>
                <span className="emph-meta">{academicYearLabel(year)}</span>
              </h2>
              <div className={cn("grid gap-1.5", layout.terms)}>
                {terms.map((term) => (
                  <TermColumn key={term} term={term} />
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
