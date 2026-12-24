import { cn } from "cn";
import { createContext, useContext, useEffect, useMemo } from "react";
import { type TermTags, termTagOf } from "~/core/catalog/term-tag";
import { missingFromSemester, missingLine } from "~/core/four-year/handoff";
import type { StatusOf } from "~/core/four-year/status";
import { fourYearTermLabel } from "~/core/four-year/terms";
import type { CourseCode, Plan, TermId } from "~/core/schema";
import type { FourYearDoc } from "~/core/schema/four-year";
import { listWords } from "~/core/words";
import { readMainPlans, useLiveQuery } from "~/state/four-year-link";
import { ROW_GAP } from "~/ui/row-gap";
import { WithTooltip } from "~/ui/tooltip";
import { addFromSchedule, SHOWN_COURSES } from "./actions";
import { fourYearDb, useFourYearFacts } from "./data";
import { useModel } from "./model";

// A semester's quiet line about its schedule, the Courses tab's line
// (~/features/plan-handoff/four-year-line) the other way: what the term's
// main schedule has a section of that the semester doesn't, with one "Add
// them". Nothing when the two agree.

/** What a semester's main schedule has that it doesn't. */
export type ScheduleGap = {
  /** The schedule's name. */
  readonly from: string;
  readonly missing: readonly CourseCode[];
};
export type ScheduleGaps = ReadonlyMap<string, ScheduleGap>;

const NO_PLANS: ReadonlyMap<TermId, Plan> = new Map();

/**
 * The schedules as last read, and from which database. Back on Plan, the page
 * draws from these at once, its semesters where they were scrolled to, and the
 * new read follows; only a first visit waits.
 */
let lastRead: { db: object; plans: ReadonlyMap<TermId, Plan> } | null = null;

/**
 * The gap of each semester that has one, read live, among the terms with
 * "View schedule" (`useTermLinks`): those Testudo lists, and until its list
 * is in, Now and Next. `undefined` until the schedules are first read, and the
 * page waits for them rather than have a card grow. `ready` once the page's
 * database is open.
 */
export function useScheduleGaps(
  doc: FourYearDoc | null,
  {
    statusOf,
    tags,
    ready,
  }: { statusOf: StatusOf; tags: TermTags; ready: boolean },
): ScheduleGaps | undefined {
  const db = ready ? fourYearDb() : null;
  const read = useLiveQuery(db ? "main schedules" : null, () =>
    // Schedules that can't be read are no reason to keep the semesters back.
    db
      ? readMainPlans(db).catch((error: unknown) => {
          console.warn("Couldn't read the schedules", error);
          return NO_PLANS;
        })
      : Promise.resolve(NO_PLANS),
  );
  useEffect(() => {
    if (db && read) lastRead = { db, plans: read };
  }, [db, read]);
  const before = db && lastRead?.db === db ? lastRead.plans : undefined;
  const plans = ready && !db ? NO_PLANS : (read ?? before);
  const listed = useFourYearFacts((s) => s.listedTermIds);
  const known = useFourYearFacts((s) => s.latestTermId !== null);
  return useMemo(() => {
    if (!plans) return undefined;
    const gaps = new Map<string, ScheduleGap>();
    for (const [termId, plan] of plans) {
      const linked = known
        ? listed.has(termId)
        : termTagOf(termId, tags) !== null;
      if (!doc || !linked) continue;
      const missing = missingFromSemester(doc, termId, plan, statusOf);
      if (missing.length > 0) gaps.set(termId, { from: plan.name, missing });
    }
    return gaps;
  }, [plans, doc, listed, known, statusOf, tags]);
}

/** The page's gaps, for its semesters. A shared plan has none. */
const GapsContext = createContext<ScheduleGaps>(new Map());
export const ScheduleGapsProvider = GapsContext.Provider;
export function useGaps(): ScheduleGaps {
  return useContext(GapsContext);
}

/** The line, at its card's foot: as tall as a row, in one line or two. */
export function ScheduleLine({
  term,
  gap,
}: {
  term: TermId;
  gap: ScheduleGap;
}) {
  const { doc } = useModel();
  const { from, missing } = gap;
  const it = missing.length === 1 ? "it" : "them";
  // The names it leaves out are in the button's tooltip.
  const which = missing.length > SHOWN_COURSES ? listWords(missing) : it;
  return (
    <div
      data-testid="schedule-line"
      className={cn(
        "flex min-h-8 items-center px-2 text-muted text-xs max-md:min-h-11 print:hidden",
        ROW_GAP,
      )}
    >
      <p>
        {missingLine(missing, from, SHOWN_COURSES)}{" "}
        <WithTooltip
          label={`Add ${which} to ${fourYearTermLabel(term)}. You can undo this`}
        >
          <button
            type="button"
            onClick={(event) => {
              // The line goes with its button: the keyboard stays on the card.
              event.currentTarget
                .closest("[data-term]")
                ?.querySelector<HTMLElement>("[data-add-course]")
                ?.focus();
              addFromSchedule(doc, term, missing, from);
            }}
            className="relative font-medium text-fg underline underline-offset-2 hover:no-underline max-md:after:absolute max-md:after:-inset-x-2 max-md:after:-inset-y-3.5"
          >
            Add {it}
          </button>
        </WithTooltip>
      </p>
    </div>
  );
}
