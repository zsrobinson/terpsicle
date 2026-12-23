import { mainPlanFor } from "../plans/main-plan";
import type {
  CourseCode,
  LocalId,
  MainPlans,
  Plan,
  TermId,
  Wildcard,
} from "../schema";
import type {
  FourYearCourseEntry,
  FourYearCreditEntry,
  FourYearDoc,
  FourYearTerm,
  FourYearTermStatus,
  FourYearWildcardEntry,
} from "../schema/four-year";
import { listWords } from "../words";

// "View schedule" (docs/V3.md §2.12): the term's main plan (docs/V2.md §5.5,
// ~/core/plans/main-plan) is the four-year plan's link, never a copy of it.
// Plan shows the link on the next semester's column; the scheduler makes or
// opens the main plan, and its Courses tab names what the column has that
// the plan doesn't.

/** The column that gets "View schedule": the first one still planned. */
export function handoffTerm(
  columns: readonly FourYearTerm[],
  statusOf: (term: FourYearTerm) => FourYearTermStatus,
): TermId | null {
  for (const term of columns)
    if (term !== "before" && statusOf(term) === "planned") return term;
  return null;
}

/** What the handoff reads of an entry: the scheduler parses no more than this. */
export type HandoffEntry =
  | Pick<FourYearCourseEntry, "kind" | "term" | "code">
  | Pick<FourYearWildcardEntry, "kind" | "term" | "wildcard">
  | Pick<FourYearCreditEntry, "kind" | "term">;

/** What a column hands the scheduler: its courses, and the placeholders it can't. */
export function handoffCourses(entries: readonly HandoffEntry[]): {
  readonly courses: CourseCode[];
  readonly placeholders: Wildcard[];
} {
  const courses: CourseCode[] = [];
  const placeholders: Wildcard[] = [];
  for (const e of entries)
    if (e.kind === "course" && !courses.includes(e.code)) courses.push(e.code);
    else if (e.kind === "wildcard") placeholders.push(e.wildcard);
  return { courses, placeholders };
}

/** A term's column of a doc (or of none), as the scheduler takes it. */
export function fourYearColumnFor(
  doc: { readonly entries: readonly HandoffEntry[] } | null,
  termId: TermId,
): ReturnType<typeof handoffCourses> {
  return handoffCourses(doc?.entries.filter((e) => e.term === termId) ?? []);
}

/** The four-year plan open in Plan, else the oldest; the scheduler reads the same one. */
export function pickFourYearDoc<
  D extends Pick<FourYearDoc, "id" | "createdAt">,
>(docs: readonly D[], activeId: LocalId | null): D | null {
  const open = docs.find((d) => d.id === activeId);
  if (open) return open;
  let oldest: D | null = null;
  for (const d of docs)
    if (oldest === null || d.createdAt < oldest.createdAt) oldest = d;
  return oldest;
}

/** What arriving from Plan does to the term's plans. */
export type PlanHandoff =
  /** The term has no plan: make "Plan A" with the courses bookmarked. */
  | { readonly kind: "create" }
  /** The term's only plan is empty (a visit made it): bookmark the courses there. */
  | { readonly kind: "fill"; readonly plan: Plan }
  /** Open the main plan as it is. */
  | { readonly kind: "open"; readonly plan: Plan }
  /** No plan and nothing to hand over: the scheduler's usual first visit. */
  | { readonly kind: "none" };

export function planHandoff(
  termId: TermId,
  plans: readonly Plan[],
  mainPlans: Readonly<MainPlans>,
  courses: readonly CourseCode[],
): PlanHandoff {
  const linked = mainPlanFor(termId, plans, mainPlans);
  if (!linked)
    return courses.length > 0 ? { kind: "create" } : { kind: "none" };
  const alone = plans.filter((p) => p.termId === termId).length === 1;
  if (alone && linked.courses.length === 0 && courses.length > 0)
    return { kind: "fill", plan: linked };
  return { kind: "open", plan: linked };
}

/** The column's courses the plan has neither placed nor bookmarked. */
export function missingFromPlan(
  courses: readonly CourseCode[],
  plan: Pick<Plan, "courses">,
): CourseCode[] {
  const there = new Set(plan.courses.map((c) => c.courseCode));
  return courses.filter((c) => !there.has(c));
}

/**
 * The other way: what the term's main schedule has a section of and its
 * semester doesn't have. Bookmarks are only maybes, so they don't count, and
 * neither does a course planned for another semester, which adding would put
 * in twice. A semester that's over and has its courses is left as it was.
 */
export function missingFromSemester(
  doc: { readonly entries: readonly HandoffEntry[] },
  termId: TermId,
  plan: Pick<Plan, "courses">,
  statusOf: (term: FourYearTerm) => FourYearTermStatus,
): CourseCode[] {
  if (statusOf(termId) === "done" && doc.entries.some((e) => e.term === termId))
    return [];
  const planned = new Set(
    doc.entries.flatMap((e) =>
      e.kind === "course" &&
      (e.term === termId ||
        (e.term !== "before" && statusOf(e.term) === "planned"))
        ? [e.code]
        : [],
    ),
  );
  const placed = plan.courses.flatMap((c) =>
    c.sectionCode !== null && !planned.has(c.courseCode) ? [c.courseCode] : [],
  );
  return [...new Set(placed)];
}

/** "From Plan A: 4 of 5 placed": how many of the column's courses have a section in the plan. */
export function placedInPlan(
  courses: readonly CourseCode[],
  plan: Pick<Plan, "courses">,
): { readonly placed: number; readonly total: number } {
  const placed = new Set(
    plan.courses.filter((c) => c.sectionCode !== null).map((c) => c.courseCode),
  );
  return {
    placed: courses.filter((c) => placed.has(c)).length,
    total: courses.length,
  };
}

/** "an" before a letter said with a vowel sound: "an FSAW course", "a DSHS course". */
function article(code: string): string {
  return "AEFHILMNORSX".includes(code.charAt(0)) ? "an" : "a";
}

/** A placeholder in a sentence: its pattern ("CMSC4XX"), or "a DSHS course". */
function placeholderName(wildcard: Wildcard): string {
  return wildcard.kind === "pattern"
    ? wildcard.pattern
    : `${article(wildcard.code)} ${wildcard.code} course`;
}

function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The toast when the scheduler bookmarks the column's courses in a plan. */
export function handoffToast(planName: string, count: number): string {
  return count === 1
    ? `${planName} has your course from your four-year plan. Pick a section for it.`
    : `${planName} has your ${count} courses from your four-year plan. Pick sections for each.`;
}

const FOUR_YEAR_PLAN = "your four-year plan";

/**
 * What one of the two has that the other doesn't, said where it's missing:
 * the Courses tab's line, and a semester card's, which names a few and counts
 * the rest (`shown`).
 */
export function missingLine(
  missing: readonly CourseCode[],
  from = FOUR_YEAR_PLAN,
  shown?: number,
): string {
  const verb = missing.length === 1 ? "isn't" : "aren't";
  return `From ${from}: ${listWords(missing, shown)} ${verb} here.`;
}

/** The Courses tab's line for the column's placeholders, which can't be bookmarked. */
export function placeholderLine(placeholders: readonly Wildcard[]): string {
  const names = [...new Set(placeholders.map(placeholderName))];
  return capitalized(
    names.length === 1
      ? `${names[0]} is a placeholder; pick a course in Search or Generate.`
      : `${listWords(names)} are placeholders; pick courses in Search or Generate.`,
  );
}

/** The Undo toast for "Add them". */
export function addedLine(
  added: readonly CourseCode[],
  from = FOUR_YEAR_PLAN,
  shown?: number,
): string {
  return `Added ${listWords(added, shown)} from ${from}`;
}

/**
 * A semester card's foot, beside "View schedule": "2 of 4 have sections in
 * Plan A" while the term's main plan hasn't placed them all; null once it
 * has, or when the semester has no courses to place.
 */
export function sectionsLine(
  planName: string,
  { placed, total }: { readonly placed: number; readonly total: number },
): string | null {
  if (total === 0 || placed >= total) return null;
  const verb = total === 1 ? "has" : "have";
  return `${placed} of ${total} ${verb} sections in ${planName}`;
}
