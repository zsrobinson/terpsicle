import { createContext, useContext, useMemo, useState } from "react";
import { seatsSettled, type TermTags, termTags } from "~/core/catalog/term-tag";
import type { FourYearCourses } from "~/core/four-year/course-lookup";
import {
  type ColumnSummary,
  type CreditTotals,
  columnSummary,
  creditTotals,
} from "~/core/four-year/credits";
import { allocateGenEds, type GenEdAllocation } from "~/core/four-year/gen-ed";
import { type GpaResult, gpaByTerm, planGpa } from "~/core/four-year/gpa";
import { handoffTerm } from "~/core/four-year/handoff";
import {
  type FourYearOfferings,
  fourYearOfferings,
  offeringDepts,
} from "~/core/four-year/offerings";
import { detectFourYearProblems } from "~/core/four-year/problems";
import { type StatusOf, statusResolver } from "~/core/four-year/status";
import {
  betweenTerms,
  defaultTargetTerm,
  fourYearColumns,
} from "~/core/four-year/terms";
import type {
  DeptCode,
  IsoDate,
  LocalId,
  PlanSearch,
  PlanTab,
  Severity,
  TermId,
} from "~/core/schema";
import type {
  FourYearDoc,
  FourYearProblem,
  FourYearTerm,
} from "~/core/schema/four-year";
import { useOfferingHistory } from "~/state/offerings";
import { useDocDepts, useFourYearFacts } from "./data";

// Everything the page shows about the open doc, worked out once per change
// by core: columns and their status, credits, GenEd progress and problems.
// Components read this and render (CLAUDE.md: "read state, call core").

export type PlanModel = {
  readonly doc: FourYearDoc;
  readonly today: IsoDate;
  readonly lookup: FourYearCourses;
  /** A department the doc needs is still loading: its problems aren't known yet. */
  readonly deptsLoading: boolean;
  /** Departments whose file didn't load: their titles can't show. */
  readonly deptsFailed: ReadonlySet<DeptCode>;
  /**
   * Some of the doc's courses didn't load, and none is still on its way: a
   * total or a list of problems would be short, so it isn't said.
   */
  readonly coursesMissing: boolean;
  /** Asks again for the departments that failed, which are loading again then. */
  readonly retryCourses: () => void;
  /**
   * What can be said of the problems, the same in the bar, the rail, the
   * phone's strip and the Problems view. `checking` until the doc's courses
   * have first answered, once per doc: a course added later from another
   * department leaves the list up. `missing` while some didn't load, and
   * `checking` again as those are asked for again.
   */
  readonly problemsState: "checking" | "missing" | "ready";
  readonly columns: readonly FourYearTerm[];
  readonly statusOf: StatusOf;
  readonly summaries: ReadonlyMap<FourYearTerm, ColumnSummary>;
  readonly totals: CreditTotals;
  readonly genEds: GenEdAllocation;
  readonly problems: readonly FourYearProblem[];
  /** When the doc's courses usually run, once the history is in; null before. */
  readonly offerings: FourYearOfferings | null;
  /** Problems by the entries they're about, for the blocks' quiet inset. */
  readonly problemsByEntry: ReadonlyMap<LocalId, readonly FourYearProblem[]>;
  /** Where Add puts a course: the picked semester (a column, or a winter or summer between them), else the one in progress or next. */
  readonly target: FourYearTerm;
  /** The next semester, which hands its courses to the scheduler (V3 §2.12). */
  readonly handoffTerm: TermId | null;
  /** Now and Next (V2 §5.5), from the same calendars as the status. */
  readonly tags: TermTags;
  /** The plan's GPA from done and in-progress terms (`planGpa`). */
  readonly gpa: GpaResult;
  /** With what-if grades in planned terms too; null while none are typed. */
  readonly projectedGpa: GpaResult | null;
  /** Each term's own GPA, by term ("Before UMD" never has one). */
  readonly termGpas: ReadonlyMap<FourYearTerm, GpaResult>;
};

export function usePlanModel(
  doc: FourYearDoc,
  today: IsoDate,
  picked: FourYearTerm | undefined,
): PlanModel {
  // The doc's departments, loaded once here for everything that shows it.
  const {
    lookup,
    loading: deptsLoading,
    failed: deptsFailed,
    retry: retryCourses,
  } = useDocDepts(doc);
  // The doc whose courses all came the last time they had all answered. Ones
  // that failed and are asked for again are checked for afresh.
  const [checkedId, setCheckedId] = useState<LocalId | null>(null);
  const answer = deptsFailed.size === 0 ? doc.id : null;
  if (!deptsLoading && checkedId !== answer) setCheckedId(answer);
  const checked = !deptsLoading || checkedId === doc.id;
  const calendars = useFourYearFacts((s) => s.calendars);
  const latestTermId = useFourYearFacts((s) => s.latestTermId);
  const listed = useFourYearFacts((s) => s.listedTermIds);
  const history = useOfferingHistory(
    useMemo(() => offeringDepts(doc, lookup), [doc, lookup]),
  );
  return useMemo(() => {
    const statusOf = statusResolver(today, calendars);
    const columns = fourYearColumns(doc);
    const offerings =
      history && latestTermId
        ? fourYearOfferings({
            doc,
            lookup,
            history: history.depts,
            recorded: history.recorded,
            listed,
            now: latestTermId,
          })
        : null;
    const problems = detectFourYearProblems({
      doc,
      lookup,
      statusOf,
      latestTermId,
      offerings,
    });
    const problemsByEntry = new Map<LocalId, FourYearProblem[]>();
    // A repeat marks the later copy only, the one its fix removes: the
    // earlier one is often a finished course, and nothing's wrong with it.
    for (const p of problems)
      for (const s of p.kind === "repeated-course"
        ? p.subjects.slice(0, 1)
        : p.subjects)
        if (s.kind === "entry")
          problemsByEntry.set(s.entryId, [
            ...(problemsByEntry.get(s.entryId) ?? []),
            p,
          ]);
    const gpa = planGpa(doc, lookup, statusOf);
    const projected = planGpa(doc, lookup, statusOf, { include: "all" });
    return {
      doc,
      today,
      lookup,
      deptsLoading,
      deptsFailed,
      coursesMissing: !deptsLoading && deptsFailed.size > 0,
      retryCourses,
      problemsState: !checked
        ? "checking"
        : deptsFailed.size > 0
          ? "missing"
          : "ready",
      columns,
      statusOf,
      summaries: new Map(
        columns.map((t) => [t, columnSummary(doc, t, lookup)] as const),
      ),
      totals: creditTotals(doc, lookup, statusOf),
      genEds: allocateGenEds(doc, lookup, statusOf),
      problems,
      offerings,
      problemsByEntry,
      handoffTerm: handoffTerm(columns, statusOf),
      tags: termTags(today, calendars),
      gpa,
      // Only when a planned term's grades add something to it.
      projectedGpa: projected.credits > gpa.credits ? projected : null,
      termGpas: gpaByTerm(doc, lookup),
      // A winter or summer a year's button added counts, though nothing's in
      // it yet: the grid shows it while Search adds to it.
      target:
        picked !== undefined &&
        (columns.includes(picked) || betweenTerms(columns).includes(picked))
          ? picked
          : defaultTargetTerm(columns, statusOf, (term) =>
              seatsSettled(
                today,
                calendars.find((c) => c.termId === term) ?? null,
                null,
              ),
            ),
    };
  }, [
    doc,
    today,
    lookup,
    deptsLoading,
    deptsFailed,
    retryCourses,
    checked,
    calendars,
    latestTermId,
    listed,
    history,
    picked,
  ]);
}

export type PlanNavOptions = {
  /** For typing and other transient changes; otherwise Back undoes it. */
  readonly replace?: boolean;
  /** Opens something the in-app Back closes (a course in the sidebar). */
  readonly drill?: boolean;
};

declare module "@tanstack/react-router" {
  interface StaticDataRouteOption {
    /** A Plan view's route says which view it is (src/routes/_app/plan.*.tsx). */
    planView?: PlanTab;
  }
}

/**
 * Where Plan is: the view on its rail (its route), and the search params.
 * Less what's typed in Search (`q`), which only Search reads, itself: with
 * it here every letter would be a new place, and render the semesters.
 */
export type PlanPlace = Omit<PlanSearch, "q"> & { readonly tab: PlanTab };

/** The page's URL state, and how to change it. */
export type PlanNav = {
  readonly search: PlanPlace;
  /**
   * Moves within Plan. A `tab` in the patch goes to that view's route
   * (`tab: undefined` is Overview); without one, the view stays.
   */
  readonly go: (
    patch: Partial<PlanSearch> & { readonly tab?: PlanTab | undefined },
    options?: PlanNavOptions,
  ) => void;
  /**
   * The in-app Back: the browser's Back when what it closes was opened in
   * the app, so the two are one thing (decisions.md, "Back and Forward undo
   * navigation"); else, after a link straight to it, `patch` in place.
   */
  readonly back: (
    patch: Partial<PlanSearch> & { readonly tab?: PlanTab | undefined },
  ) => void;
};

/** Closes what's open over the view: a course, or a transfer credit. */
export const CLOSE_DRILL = { course: undefined, credit: undefined } as const;

/** Whether a course or a transfer credit is open over the view. */
export function isDrilled(search: PlanSearch): boolean {
  return search.course !== undefined || search.credit !== undefined;
}

const NavContext = createContext<PlanNav | null>(null);
export const PlanNavProvider = NavContext.Provider;

export function usePlanNav(): PlanNav {
  const nav = useContext(NavContext);
  if (!nav) throw new Error("usePlanNav outside PlanNavProvider");
  return nav;
}

const ModelContext = createContext<PlanModel | null>(null);
export const PlanModelProvider = ModelContext.Provider;

export function useModel(): PlanModel {
  const model = useContext(ModelContext);
  if (!model) throw new Error("useModel outside PlanModelProvider");
  return model;
}

/**
 * A four-year plan someone shared (/plan/shared): the same semesters and
 * blocks, with nothing to press that would change it.
 */
const ReadOnlyContext = createContext(false);
export const PlanReadOnlyProvider = ReadOnlyContext.Provider;

export function usePlanReadOnly(): boolean {
  return useContext(ReadOnlyContext);
}

/** Problems by severity, for the scheduler's words ("1 problem · 2 notes"). */
export function useProblemCounts(): Record<Severity, number> {
  const { problems } = useModel();
  return useMemo(() => {
    const counts: Record<Severity, number> = { error: 0, warning: 0, info: 0 };
    for (const p of problems) counts[p.severity]++;
    return counts;
  }, [problems]);
}
