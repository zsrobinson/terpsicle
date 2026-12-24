import type { Grade, LocalId } from "../schema";
import type {
  FourYearDoc,
  FourYearEntry,
  FourYearTerm,
  FourYearTermStatus,
} from "../schema/four-year";
import {
  countsAsCode,
  courseDetails,
  type FourYearCourses,
  isRepeatable,
  sameCourseKey,
} from "./course-lookup";
import type { StatusOf } from "./status";
import { entriesInTerm } from "./terms";

// Credits (docs/V3.md §2.6): earned, in progress and planned, against 120.

/** Most UMD degrees need 120 credits. */
export const CREDITS_GOAL = 120;

/** Full time at UMD, for `light-semester`. */
export const FULL_TIME_CREDITS = 12;

export const CREDITS_GOAL_TOOLTIP =
  "Most UMD degrees need 120 credits. Yours may need more; your degree audit has the number.";

/**
 * Grades that earn no credit: F and XF, and the ones that aren't a result
 * yet or never are (incomplete, no grade reported, audit).
 */
export const NO_CREDIT_GRADES: ReadonlySet<Grade> = new Set<Grade>([
  "F",
  "XF",
  "I",
  "NG",
  "AUD",
]);

/**
 * An entry's credits: a course's index credits (the entry's own for a
 * variable-credit course, or its minimum until one is set), a placeholder's
 * or a credit entry's own. A course whose department hasn't loaded counts 0
 * until it does.
 */
export function entryCredits(
  entry: FourYearEntry,
  lookup: FourYearCourses,
): number {
  if (entry.kind !== "course") return entry.credits;
  return entry.credits ?? lookup.courses.get(entry.code)?.credits.min ?? 0;
}

/**
 * Whether these entries' credits are their real count: no course among them
 * is waiting on its department's file (it would count 0 until then, so a
 * total would read low, then jump). A course the loaded department doesn't
 * list counts 0 for good, so it's known; so does one whose department
 * failed to load (`failed`): no answer is coming, so waiting would never end.
 */
export function creditsKnown(
  entries: Iterable<FourYearEntry>,
  lookup: FourYearCourses,
  failed: ReadonlySet<string> = new Set(),
): boolean {
  for (const entry of entries) {
    if (entry.kind !== "course" || entry.credits !== null) continue;
    const dept = entry.code.slice(0, 4);
    if (!lookup.loadedDepts.has(dept) && !failed.has(dept)) return false;
  }
  return true;
}

/**
 * Entries a later attempt replaces: a course taken twice counts once, the
 * later attempt, unless Testudo says it's repeatable. Credit that counts as
 * a course is an attempt at it, so taking the course again replaces it.
 * With `statusOf`, an attempt that's only planned never replaces one that's
 * done or in progress, unless its grade earned nothing: those credits are
 * real now, and the planned copy is the one that counts once (a sample plan's
 * course you've since taken, a retake you may not need). Nor does one that
 * earned nothing (a failed or audited retake) replace one that did.
 */
export function supersededAttempts(
  doc: Pick<FourYearDoc, "entries" | "grades">,
  lookup: FourYearCourses,
  statusOf?: StatusOf,
): Set<LocalId> {
  const latest = new Map<string, FourYearEntry>();
  const out = new Set<LocalId>();
  // Entries are in column order, so a later one is a later attempt.
  for (const entry of doc.entries) {
    const code = countsAsCode(lookup, entry);
    if (code === null) continue;
    const course = lookup.courses.get(code);
    if (course && isRepeatable(course)) continue;
    const key = sameCourseKey(lookup, code);
    const earlier = latest.get(key);
    if (
      earlier &&
      statusOf &&
      statusOf(earlier.term) !== "planned" &&
      !earnedNothing(doc, earlier) &&
      (statusOf(entry.term) === "planned" || earnedNothing(doc, entry))
    ) {
      out.add(entry.id);
      continue;
    }
    if (earlier !== undefined) out.add(earlier.id);
    latest.set(key, entry);
  }
  return out;
}

const D_GRADES: ReadonlySet<Grade> = new Set<Grade>(["D+", "D", "D-"]);

/**
 * Whether an entry is Academic Writing finished with a grade too low for it:
 * a D earns credit, but Testudo lists the category as needing a C-, the only
 * one that does. A planned course's grade is only a guess. Taking it again
 * is the point, so that attempt fills the category (`writingAttempts`) and
 * isn't a repeat, though the credits count once.
 */
export function tooLowForWriting(
  doc: Pick<FourYearDoc, "grades">,
  entry: FourYearEntry,
  lookup: FourYearCourses,
  statusOf: StatusOf,
): boolean {
  const grade = doc.grades[entry.id];
  return (
    grade !== undefined &&
    D_GRADES.has(grade) &&
    statusOf(entry.term) !== "planned" &&
    entry.kind === "course" &&
    (lookup.courses
      .get(entry.code)
      ?.genEds.some((group) => group.some((o) => o.code === "FSAW")) ??
      courseDetails(lookup, entry)?.genEds.includes("FSAW") ??
      false)
  );
}

/**
 * The entries that fill Academic Writing in place of a counted attempt whose
 * grade is too low: another attempt at the course, planned or finished with
 * a grade that will do.
 */
export function writingAttempts(
  doc: Pick<FourYearDoc, "entries" | "grades">,
  counted: ReadonlySet<LocalId>,
  lookup: FourYearCourses,
  statusOf: StatusOf,
): Set<LocalId> {
  const out = new Set<LocalId>();
  const keyOf = (entry: FourYearEntry) => {
    const code = countsAsCode(lookup, entry);
    return code === null ? null : sameCourseKey(lookup, code);
  };
  for (const low of doc.entries) {
    if (!counted.has(low.id) || !tooLowForWriting(doc, low, lookup, statusOf))
      continue;
    const key = keyOf(low);
    const again = doc.entries.find(
      (e) =>
        e.id !== low.id &&
        keyOf(e) === key &&
        !(statusOf(e.term) !== "planned" && earnedNothing(doc, e)) &&
        !tooLowForWriting(doc, e, lookup, statusOf),
    );
    if (again) out.add(again.id);
  }
  return out;
}

/** Whether an entry's grade earned nothing. */
export function earnedNothing(
  doc: Pick<FourYearDoc, "grades">,
  entry: FourYearEntry,
): boolean {
  const grade = doc.grades[entry.id];
  return grade !== undefined && NO_CREDIT_GRADES.has(grade);
}

/**
 * Entries that count toward credits and GenEds: all but attempts a later
 * one replaces and courses whose grade earned nothing: finished ones, and
 * ones with their grade in while the semester still counts as in progress. A
 * planned course's grade is only a guess.
 */
export function countedEntries(
  doc: Pick<FourYearDoc, "entries" | "grades">,
  lookup: FourYearCourses,
  statusOf: StatusOf,
): FourYearEntry[] {
  const superseded = supersededAttempts(doc, lookup, statusOf);
  return doc.entries.filter(
    (e) =>
      !superseded.has(e.id) &&
      !(statusOf(e.term) !== "planned" && earnedNothing(doc, e)),
  );
}

export type CreditTotals = {
  /** Done terms and "Before UMD". */
  readonly earned: number;
  readonly inProgress: number;
  readonly planned: number;
  /** All three: the header's "99 of 120 credits". */
  readonly total: number;
};

function round(x: number): number {
  return Math.round(x * 10) / 10;
}

export function creditTotals(
  doc: Pick<FourYearDoc, "entries" | "grades">,
  lookup: FourYearCourses,
  statusOf: StatusOf,
): CreditTotals {
  const sums = { done: 0, "in-progress": 0, planned: 0 };
  for (const entry of countedEntries(doc, lookup, statusOf))
    sums[statusOf(entry.term)] += entryCredits(entry, lookup);
  const earned = round(sums.done);
  const inProgress = round(sums["in-progress"]);
  const planned = round(sums.planned);
  return {
    earned,
    inProgress,
    planned,
    total: round(earned + inProgress + planned),
  };
}

/** A credit's or a requirement's state, in the degree audit's own words. */
export const PROGRESS_LABELS = {
  done: "Complete",
  "in-progress": "In progress",
  planned: "Planned",
} as const satisfies Record<FourYearTermStatus, string>;

export type CreditSegment = {
  readonly status: FourYearTermStatus;
  readonly credits: number;
  /** Its share of the meter, 0 to 1. */
  readonly share: number;
};

/**
 * The credit meter's segments in the order they're earned: complete, in
 * progress, planned, each only when it has credits. Their shares are of the
 * 120, or of the plan when it holds more, so what's left is what they don't
 * fill.
 */
export function creditSegments(totals: CreditTotals): CreditSegment[] {
  const scale = Math.max(CREDITS_GOAL, totals.total);
  const by: Record<FourYearTermStatus, number> = {
    done: totals.earned,
    "in-progress": totals.inProgress,
    planned: totals.planned,
  };
  return (["done", "in-progress", "planned"] as const)
    .filter((status) => by[status] > 0)
    .map((status) => ({
      status,
      credits: by[status],
      share: by[status] / scale,
    }));
}

/** "99 of 120 credits". */
export function creditsHeadline(totals: Pick<CreditTotals, "total">): string {
  return `${totals.total} of ${CREDITS_GOAL} credits`;
}

export type ColumnSummary = {
  readonly entries: number;
  /** What it counts: a variable-credit course at its least until one's picked. */
  readonly credits: number;
  /** With those courses at their most: the top of the range a column shows. */
  readonly creditsMax: number;
};

/** What a column holds, as it shows: every block, at its credits. */
export function columnSummary(
  doc: Pick<FourYearDoc, "entries">,
  term: FourYearTerm,
  lookup: FourYearCourses,
): ColumnSummary {
  const entries = entriesInTerm(doc, term);
  const most = (e: FourYearEntry) =>
    e.kind === "course" && e.credits === null
      ? (lookup.courses.get(e.code)?.credits.max ?? entryCredits(e, lookup))
      : entryCredits(e, lookup);
  return {
    entries: entries.length,
    credits: round(entries.reduce((n, e) => n + entryCredits(e, lookup), 0)),
    creditsMax: round(entries.reduce((n, e) => n + most(e), 0)),
  };
}

/** "15 cr", or "13–15 cr" while a variable-credit course has none picked. */
export function columnCredits({
  credits,
  creditsMax,
}: Pick<ColumnSummary, "credits" | "creditsMax">): string {
  return creditsMax > credits ? `${credits}–${creditsMax} cr` : `${credits} cr`;
}

/** "14 credits", "1 credit", "13–16 credits": a semester's header. */
export function columnCreditsLabel({
  credits,
  creditsMax,
}: Pick<ColumnSummary, "credits" | "creditsMax">): string {
  if (creditsMax > credits) return `${credits}–${creditsMax} credits`;
  return `${credits} ${credits === 1 ? "credit" : "credits"}`;
}
