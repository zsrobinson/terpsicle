import { useMemo } from "react";
import {
  buildCatalogIndex,
  type CatalogIndex,
  pendingPlanDepts,
  pickTerm,
  placedSections,
  type SectionRef,
} from "~/core/catalog";
import { courseDept } from "~/core/catalog/plan-diff";
import {
  chatTerm,
  classesUnderWay,
  seatsSettled,
  type TermTags,
  termTagCandidates,
  termTags,
} from "~/core/catalog/term-tag";
import { planCourseColors } from "~/core/color";
import { buildFitContext, type FitContext } from "~/core/fit";
import {
  creditsLabel,
  hasDrafts,
  mainPlanFor,
  planCredits,
  takingClassesIn,
} from "~/core/plans";
import { countBySeverity, planProblems, withWatches } from "~/core/problems";
import type {
  Block,
  ChangesFile,
  Connection,
  CourseCode,
  CourseColor,
  DeptCode,
  IsoDate,
  Manifest,
  Plan,
  Problem,
  SeatsFile,
  Term,
  TermId,
  TravelSettings,
} from "~/core/schema";
import { sharedViewPlan } from "~/core/share";
import { type CampusMap, planConnections } from "~/core/travel";
import { deptOf, type TermCatalog, useCatalog } from "./catalog-store";
import {
  useAcademicCalendar,
  useAcademicCalendars,
  useCampus,
} from "./data-hooks";
import { lastResult } from "./last-result";
import { activePlanId, plansInTerm } from "./plan-ops";
import { useWatchedSections } from "./query/seat-watches";
import { type SharedView, sharedPlanColors, useShare } from "./share-store";
import { useUi } from "./ui-store";
import { useWorkspace } from "./workspace-store";

// The hooks features read the shell's state through. Components stay thin:
// read these, call core, render (CLAUDE.md).

export interface ActiveTerm {
  /** The term on screen: the shared plan's while one is open, else the person's. */
  term: Term | undefined;
  termId: TermId | null;
  /** Every published term, newest first; null while loading. */
  terms: readonly Term[] | null;
}

/** The term on screen, outside React (actions). Same rule as `useActiveTerm`. */
export function readActiveTermId(): TermId | null {
  const { terms } = useCatalog.getState();
  const shared = useShare.getState().shared;
  if (shared) return shared.payload.termId;
  if (!terms) return null;
  return pickTerm(terms, useUi.getState().lastTermId)?.id ?? null;
}

export function useActiveTerm(): ActiveTerm {
  const terms = useCatalog((s) => s.terms);
  const lastTermId = useUi((s) => s.lastTermId);
  const sharedTermId = useShare((s) => s.shared?.payload.termId ?? null);
  return useMemo(() => {
    if (!terms) return { term: undefined, termId: sharedTermId, terms };
    const term = sharedTermId
      ? terms.find((t) => t.id === sharedTermId)
      : pickTerm(terms, lastTermId);
    return { term, termId: term?.id ?? sharedTermId, terms };
  }, [terms, lastTermId, sharedTermId]);
}

/** The person's plans in a term, in tab order. */
export function useTermPlans(termId: TermId | null): readonly Plan[] {
  const plans = useWorkspace((s) => s.plans);
  return useMemo(
    () => (termId ? plansInTerm(plans, termId) : []),
    [plans, termId],
  );
}

/** The term's main plan (V2 §5.5): the choice, else its first tab. */
export function useMainPlan(termId: TermId | null): Plan | null {
  return useWorkspace((s) =>
    termId ? mainPlanFor(termId, s.plans, s.mainPlans) : null,
  );
}

/** Whether the term has two or more plans, so its main plan gets a mark. */
export function useHasDrafts(termId: TermId | null): boolean {
  return useWorkspace((s) => (termId ? hasDrafts(s.plans, termId) : false));
}

// One for every render: making a format costs a slow phone milliseconds, and
// the calendar asks for today each time it draws.
const NEW_YORK_DATE = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York",
});

/**
 * Today's date in College Park. Intl, not ~/core/todo's clock: that would
 * load the .ics date code with the scheduler's first page.
 */
function newYorkToday(): IsoDate {
  return NEW_YORK_DATE.format(Date.now());
}

/**
 * Today, and the academic calendars of the terms that can be Now or Next,
 * loaded here when Testudo lists them.
 */
function useTagCalendars() {
  const terms = useCatalog((s) => s.terms);
  const today = newYorkToday();
  const wanted = termTagCandidates(today)
    .filter((id) => terms?.some((t) => t.id === id))
    .join(",");
  const ids = useMemo(() => (wanted ? wanted.split(",") : []), [wanted]);
  return { terms, today, calendars: useAcademicCalendars(ids) };
}

/** Now and Next (term tags) today. */
export function useTermTags(): TermTags {
  const { today, calendars } = useTagCalendars();
  return useMemo(() => termTags(today, calendars), [today, calendars]);
}

/**
 * Whether classes are on in a term today; null while its calendar is still
 * loading, for a term that could be. Only those are asked about.
 */
export function useClassesUnderWay(termId: TermId | null): boolean | null {
  const today = newYorkToday();
  const possible = termId !== null && termTagCandidates(today).includes(termId);
  const { calendar, state } = useAcademicCalendar(possible ? termId : null);
  if (!possible) return termId === null ? null : false;
  if (state === "loading" || state === "idle") return null;
  return classesUnderWay(termId, today, calendar);
}

/**
 * Whether a term's seats are past acting on (`seatsSettled`): a full section
 * isn't a problem there, and offers no seat watch.
 */
export function useSeatsSettled(termId: TermId | null): boolean {
  const { calendar } = useAcademicCalendar(termId);
  const term = useCatalog((s) => s.terms?.find((t) => t.id === termId) ?? null);
  return seatsSettled(newYorkToday(), calendar, term);
}

/**
 * Chat's term today (`chatTerm`): the only term whose chats you can join,
 * from the terms your plans have a class in.
 */
export function useChatTerm(): TermId | null {
  const { terms, today, calendars } = useTagCalendars();
  const plans = useWorkspace((s) => s.plans);
  const mainPlans = useWorkspace((s) => s.mainPlans);
  return useMemo(
    () =>
      terms
        ? chatTerm(today, terms, calendars, takingClassesIn(plans, mainPlans))
        : null,
    [terms, today, calendars, plans, mainPlans],
  );
}

/** The id of the person's open plan in a term. */
export function useActivePlanId(termId: TermId | null): string | undefined {
  return useWorkspace((s) => (termId ? activePlanId(s, termId) : undefined));
}

/**
 * The plan on screen. Features render this, never a plan picked by hand, so
 * the shared-link view works everywhere for free. When `readOnly`, offer no
 * edits: the plan isn't the person's.
 */
export type CurrentPlan = {
  source: "own" | "shared";
  readOnly: boolean;
  termId: TermId;
  plan: Plan;
  /**
   * The term's blocks (blocks are per term, not per plan); in the shared
   * view, the sharer's blocks, shown only there.
   */
  blocks: readonly Block[];
  /** Colors by course; in the shared view, the sharer's first. */
  colors: Readonly<Partial<Record<CourseCode, CourseColor>>>;
};

const EPOCH = new Date(0).toISOString();

/**
 * One object per state, shared by every component that reads the plan: the
 * caches below key on its plan and blocks, and one made by each component
 * would miss them all (docs: src/features/schedule/README.md, "Speed").
 */
const currentPlanFor = lastResult(
  (
    termId: TermId | null,
    shared: SharedView | null,
    plans: readonly Plan[],
    blocks: readonly Block[],
    colors: Readonly<Partial<Record<CourseCode, CourseColor>>>,
    activeId: string | undefined,
    /** Read for a shared plan only: its sections come from the catalog. */
    index: CatalogIndex | undefined,
  ): CurrentPlan | null => {
    if (!termId) return null;
    if (shared) {
      const { payload } = shared;
      // Sections the catalog doesn't have (yet, or any more) get an empty
      // snapshot, so Problems reports them as cancelled (DATA §8).
      const plan = sharedViewPlan(
        payload,
        index ?? buildCatalogIndex(termId, []),
        "shared-plan",
        EPOCH,
      );
      return {
        source: "shared",
        readOnly: true,
        termId,
        plan,
        blocks: (payload.blocks ?? []).map((b, i) => ({
          ...b,
          id: `shared-block-${i}`,
          termId,
        })),
        colors: sharedPlanColors(plan, payload, colors),
      };
    }
    const plan = plans.find((p) => p.id === activeId);
    if (!plan) return null;
    return {
      source: "own",
      readOnly: false,
      termId,
      plan,
      blocks: blocks.filter((b) => b.termId === termId),
      colors: planCourseColors(plan, colors),
    };
  },
);

export function useCurrentPlan(): CurrentPlan | null {
  const { termId } = useActiveTerm();
  const shared = useShare((s) => s.shared);
  const plans = useWorkspace((s) => s.plans);
  const blocks = useWorkspace((s) => s.blocks);
  const colors = useWorkspace((s) => s.colors);
  const activeId = useActivePlanId(termId);
  const index = useCatalog((s) =>
    shared && termId ? s.byTerm[termId]?.index : undefined,
  );
  return currentPlanFor(termId, shared, plans, blocks, colors, activeId, index);
}

/** The loaded catalog of a term: its index, seats, changes, and whether it's complete. */
export function useTermCatalog(termId: TermId | null): TermCatalog | undefined {
  return useCatalog((s) => (termId ? s.byTerm[termId] : undefined));
}

/**
 * Whether a term's catalog would have a course by now if it's offered: its
 * department has loaded, or the term has no such department.
 */
export function courseSettled(catalog: TermCatalog, code: CourseCode): boolean {
  const dept = deptOf(code);
  return (
    catalog.complete ||
    catalog.depts[dept] === "ready" ||
    (catalog.manifest !== null &&
      !catalog.manifest.departments.some((d) => d.code === dept))
  );
}

const placedFor = lastResult(
  (plan: Plan, index: CatalogIndex): readonly SectionRef[] =>
    placedSections(plan, index),
);
const fitFor = lastResult(
  (
    plan: Plan,
    index: CatalogIndex,
    blocks: readonly Block[],
    travel: TravelSettings,
    campus: CampusMap,
    pendingDepts: ReadonlySet<DeptCode>,
  ): FitContext =>
    buildFitContext({ plan, index, blocks, travel, campus, pendingDepts }),
);
/** Its own cache: `deptSet` below holds another list. */
const fitDeptSet = lastResult(
  (joined: string): ReadonlySet<DeptCode> =>
    new Set(joined ? joined.split(",") : []),
);
const connectionsFor = lastResult(
  (
    sections: readonly SectionRef[],
    travel: TravelSettings,
    campus: CampusMap,
  ): readonly Connection[] => planConnections(sections, travel, campus),
);
const problemsFor = lastResult(
  (
    plan: Plan,
    index: CatalogIndex,
    blocks: readonly Block[],
    travel: TravelSettings,
    campus: CampusMap,
    seats: SeatsFile | null,
    seatsFrozen: boolean,
    changes: ChangesFile | null,
    pendingDepts: ReadonlySet<DeptCode>,
  ): readonly Problem[] =>
    planProblems({
      plan,
      index,
      blocks,
      travel,
      campus,
      seats: seats?.seats ?? null,
      seatsFrozen,
      changes: changes?.changes ?? [],
      pendingDepts,
    }),
);
const listedDepts = lastResult(
  (manifest: Manifest): ReadonlySet<DeptCode> =>
    new Set(manifest.departments.map((d) => d.code)),
);
/** One Set per distinct list, so the problems cache holds across renders. */
const deptSet = lastResult(
  (joined: string): ReadonlySet<DeptCode> =>
    new Set(joined ? joined.split(",") : []),
);

/** Whether the whole catalog of the term on screen is in (`TermCatalog.settled`). */
export function useTermSettled(): boolean {
  const { termId } = useActiveTerm();
  return useCatalog((s) =>
    termId ? (s.byTerm[termId]?.settled ?? false) : false,
  );
}

/** The current plan's placed sections as they are in the catalog, in plan order. */
export function usePlacedSections(): readonly SectionRef[] {
  const current = useCurrentPlan();
  const catalog = useTermCatalog(current?.termId ?? null);
  if (!current || !catalog) return NO_SECTIONS;
  return placedFor(current.plan, catalog.index);
}
const NO_SECTIONS: readonly SectionRef[] = [];

/**
 * Whether the term's catalog can say what each of `codes` is: every one is in
 * its index, or the catalog has settled (what it lacks, the term doesn't have)
 * or can't load. A panel whose rows turn on these draws them once this is true,
 * so they arrive at their final size.
 */
export function useCoursesKnown(
  termId: TermId | null,
  codes: readonly CourseCode[],
): boolean {
  return useCatalog((s) => {
    if (s.termsState === "error") return true;
    const t = termId ? s.byTerm[termId] : undefined;
    if (!t) return false;
    if (t.manifestState === "error" || t.settled || t.complete) return true;
    return codes.every((code) => t.index.courses.has(code));
  });
}

/** Travel settings and the campus map, for anything computing travel. */
export function useTravel(): { travel: TravelSettings; campus: CampusMap } {
  const travel = useWorkspace((s) => s.travel);
  // Read only: the scheduler loads it once the plan has a placed section.
  const { campus } = useCampus(false);
  return useMemo(() => ({ travel, campus }), [travel, campus]);
}

/**
 * Core's fit context for the plan on screen (fit labels, "Fits my plan",
 * ghosts), built once per plan state and shared. A placed course whose
 * department hasn't loaded counts as the plan remembers it, so nothing that
 * says a fit has to wait. Null without a plan.
 */
export function useFitContext(): FitContext | null {
  const current = useCurrentPlan();
  const catalog = useTermCatalog(current?.termId ?? null);
  const { travel, campus } = useTravel();
  if (!current || !catalog) return null;
  const pending = catalog.manifest
    ? pendingPlanDepts(
        current.plan,
        listedDepts(catalog.manifest),
        (dept) => catalog.depts[dept] === "ready",
      )
    : [];
  return fitFor(
    current.plan,
    catalog.index,
    current.blocks,
    travel,
    campus,
    fitDeptSet([...pending].sort().join(",")),
  );
}

/** Connections between the plan's back-to-back classes (travel pills, Problems' Walks). */
export function usePlanConnections(): readonly Connection[] {
  const sections = usePlacedSections();
  const { travel, campus } = useTravel();
  return connectionsFor(sections, travel, campus);
}

/**
 * The plan's credits in words ("16 credits"), or null while they'd be wrong: no
 * plan, or a placed course whose department hasn't loaded yet (it would count
 * as nothing). An empty plan is "0 credits".
 */
export function useCreditsLabel(): string | null {
  const current = useCurrentPlan();
  const catalog = useTermCatalog(current?.termId ?? null);
  return useMemo(() => {
    if (!current) return null;
    if (current.plan.courses.every((c) => c.sectionCode === null))
      return creditsLabel({ min: 0, max: 0 });
    if (!catalog || !placedDeptsLoaded(current.plan, catalog)) return null;
    return creditsLabel(planCredits(current.plan, catalog.index));
  }, [current, catalog]);
}

/**
 * Whether every placed course's department has loaded (or failed to, or isn't
 * listed any more), so what the plan shows from them is whole: its credits, and
 * its classes on the calendar. Until then a placed section draws nothing and
 * counts nothing.
 */
export function placedDeptsLoaded(
  plan: Pick<Plan, "courses">,
  catalog: TermCatalog,
): boolean {
  if (plan.courses.every((c) => c.sectionCode === null)) return true;
  if (!catalog.manifest) return false;
  const listed = new Set(catalog.manifest.departments.map((d) => d.code));
  return plan.courses.every((c) => {
    if (c.sectionCode === null) return true;
    // Its course is in the index: known, even while a poll refetches its
    // department (its state says "loading" again, its data is still here).
    if (catalog.index.courses.has(c.courseCode)) return true;
    const dept = courseDept(c.courseCode);
    const state = catalog.depts[dept];
    return !listed.has(dept) || state === "ready" || state === "error";
  });
}

const NO_PROBLEMS: readonly Problem[] = [];

export interface PlanProblemsState {
  /** Most serious first (SPEC §3.6). */
  problems: readonly Problem[];
  /**
   * The plan's own departments are still loading, so `problems` is empty
   * for now: show a neutral state, never "No problems".
   */
  checking: boolean;
}

const NOTHING_TO_CHECK: PlanProblemsState = {
  problems: NO_PROBLEMS,
  checking: false,
};
const CHECKING: PlanProblemsState = { problems: NO_PROBLEMS, checking: true };

/**
 * The current plan's problems, as soon as the plan's own departments have
 * loaded, not the whole term. A section missing from a loaded department is
 * cancelled; one in a department that failed to load is left out rather than
 * called cancelled.
 */
export function usePlanProblemsState(): PlanProblemsState {
  const current = useCurrentPlan();
  // Before the plans or the terms have loaded, there's no plan yet to check:
  // checking, never "no problems". With a plan, neither says anything, so
  // neither renders anyone.
  const plansLoaded = useWorkspace((s) => current !== null || s.hydrated);
  const termsLoaded = useCatalog(
    (s) => current !== null || s.terms !== null || s.termsState === "error",
  );
  const catalog = useTermCatalog(current?.termId ?? null);
  const { travel, campus } = useTravel();
  const seatsFrozen = useSeatsSettled(current?.termId ?? null);
  // A watched full section is a note, not a problem (withWatches).
  const watched = useWatchedSections(current?.termId ?? null);
  // Memoized on the result's inputs, so consumers get a stable object.
  const inputs = (() => {
    if (!current)
      return plansLoaded && termsLoaded ? null : ("checking" as const);
    if (current.plan.courses.length === 0) return deptSet("");
    if (!catalog?.manifest) return "checking" as const;
    const depts = catalog.depts;
    const pending = pendingPlanDepts(
      current.plan,
      listedDepts(catalog.manifest),
      (dept) => depts[dept] === "ready",
    );
    if ([...pending].some((dept) => depts[dept] !== "error"))
      return "checking" as const;
    return deptSet([...pending].sort().join(","));
  })();
  const detected =
    inputs && typeof inputs !== "string" && current && catalog
      ? problemsFor(
          current.plan,
          catalog.index,
          current.blocks,
          travel,
          campus,
          catalog.seats,
          seatsFrozen,
          catalog.changes,
          inputs,
        )
      : NO_PROBLEMS;
  const problems = useMemo(
    () =>
      current?.readOnly || detected === NO_PROBLEMS
        ? detected
        : withWatches(detected, watched),
    [detected, watched, current?.readOnly],
  );
  return useMemo(
    () =>
      inputs === "checking"
        ? CHECKING
        : problems === NO_PROBLEMS
          ? NOTHING_TO_CHECK
          : { problems, checking: false },
    [inputs, problems],
  );
}

/** The current plan's problems; empty while its departments load (`usePlanProblemsState`). */
export function usePlanProblems(): readonly Problem[] {
  return usePlanProblemsState().problems;
}

export interface ProblemCounts {
  error: number;
  warning: number;
  info: number;
}

export function useProblemCounts(): ProblemCounts {
  const problems = usePlanProblems();
  return useMemo(() => countBySeverity(problems), [problems]);
}
