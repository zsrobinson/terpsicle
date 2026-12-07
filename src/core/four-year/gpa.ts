import { formatGpa } from "../grades/grades";
import type { Grade } from "../schema";
import type {
  FourYearDoc,
  FourYearEntry,
  FourYearTerm,
} from "../schema/four-year";
import type { FourYearCourses } from "./course-lookup";
import { entryCredits } from "./credits";
import type { StatusOf } from "./status";
import { compareFourYearTerms } from "./terms";

// A four-year plan's GPA, as UMD figures it: UMD policy III-6.30(A)
// ("Policies concerning academic transcripts and calculation of grade point
// average", policies.umd.edu) and the Faculty Handbook's grade definitions.
// Grades are plan data like any other (the person types or imports them), so
// this reads `doc.grades` the way credits read entries.

/** Marks that never enter a GPA: neither their points nor their credits. */
const NOT_IN_GPA = [
  "P",
  "S",
  "I",
  "NG",
  "AUD",
] as const satisfies readonly Grade[];

/** A grade that counts toward GPA. */
export type GpaGrade = Exclude<Grade, (typeof NOT_IN_GPA)[number]>;

/**
 * Quality points per credit. XF (F for academic dishonesty) counts as an F:
 * 0 points, its credits attempted still in the denominator.
 */
export const QUALITY_POINTS = {
  "A+": 4.0,
  A: 4.0,
  "A-": 3.7,
  "B+": 3.3,
  B: 3.0,
  "B-": 2.7,
  "C+": 2.3,
  C: 2.0,
  "C-": 1.7,
  "D+": 1.3,
  D: 1.0,
  "D-": 0.7,
  F: 0.0,
  XF: 0.0,
} as const satisfies Record<GpaGrade, number>;

// Every grade the schema has, so a new one fails the typecheck until it's
// placed here, in or out of the GPA.
const POINTS: Record<Grade, number | null> = {
  ...QUALITY_POINTS,
  P: null,
  S: null,
  I: null,
  NG: null,
  AUD: null,
};

/** Whether a grade enters the GPA: the letters and XF, not P, S, I, NG or AUD. */
export function gradeCountsInGpa(grade: Grade): grade is GpaGrade {
  return POINTS[grade] !== null;
}

export type GpaResult = {
  /** Unrounded; null while no credits count (nothing graded yet). */
  readonly gpa: number | null;
  /** GPA credits: credits attempted with a grade that counts. */
  readonly credits: number;
  readonly qualityPoints: number;
};

/** What a graded entry adds to a GPA, or null when it adds nothing. */
function gpaPart(
  doc: Pick<FourYearDoc, "grades">,
  entry: FourYearEntry,
  lookup: FourYearCourses,
): { credits: number; points: number } | null {
  // Only UMD courses: "Before UMD" holds AP, exam and transfer credit, which
  // UMD never puts in its GPA, and a `credit` entry is that kind too.
  if (entry.kind !== "course" || entry.term === "before") return null;
  const grade = doc.grades[entry.id];
  if (grade === undefined) return null;
  const points = POINTS[grade];
  if (points === null) return null;
  const credits = entryCredits(entry, lookup);
  return { credits, points: points * credits };
}

// Sums of tenths and hundredths drift (3.7 × 3 = 11.100000000000001); three
// places is finer than any transcript prints.
function round(x: number): number {
  return Math.round(x * 1000) / 1000;
}

// Every graded attempt counts, repeats included: UMD's GPA "will include all
// attempts at a given course" (Registrar, repeat policy). The exceptions for
// a repeat in the first semester or first 24 attempted credits need records
// a plan doesn't have. So no `supersededAttempts` here, unlike credits.
function gpaOf(
  doc: Pick<FourYearDoc, "grades">,
  entries: Iterable<FourYearEntry>,
  lookup: FourYearCourses,
): GpaResult {
  let credits = 0;
  let qualityPoints = 0;
  for (const entry of entries) {
    const part = gpaPart(doc, entry, lookup);
    if (!part) continue;
    credits += part.credits;
    qualityPoints += part.points;
  }
  return {
    gpa: credits > 0 ? qualityPoints / credits : null,
    credits: round(credits),
    qualityPoints: round(qualityPoints),
  };
}

/**
 * One term's GPA from every grade in it. A planned term's grades are what-if
 * grades; the caller knows the term's status and says so.
 */
export function termGpa(
  doc: Pick<FourYearDoc, "entries" | "grades">,
  term: FourYearTerm,
  lookup: FourYearCourses,
): GpaResult {
  return gpaOf(
    doc,
    doc.entries.filter((e) => e.term === term),
    lookup,
  );
}

/** Every term's GPA, by term, for each term that has an entry ("Before UMD" aside). */
export function gpaByTerm(
  doc: Pick<FourYearDoc, "entries" | "grades">,
  lookup: FourYearCourses,
): Map<FourYearTerm, GpaResult> {
  const byTerm = new Map<FourYearTerm, FourYearEntry[]>();
  for (const entry of doc.entries) {
    if (entry.term === "before") continue;
    const list = byTerm.get(entry.term);
    if (list) list.push(entry);
    else byTerm.set(entry.term, [entry]);
  }
  const out = new Map<FourYearTerm, GpaResult>();
  for (const [term, entries] of byTerm)
    out.set(term, gpaOf(doc, entries, lookup));
  return out;
}

export type PlanGpaOptions = {
  /**
   * "done" (the default): grades in done and in-progress terms, the GPA you
   * have. "all" adds grades typed for planned terms: the projected GPA.
   */
  readonly include?: "done" | "all";
  /** Only terms up to and including this one: the cumulative GPA through it. */
  readonly upTo?: FourYearTerm;
};

/**
 * The plan's cumulative GPA. A grade is only ever set once it's known (or
 * typed as a what-if), so an in-progress term counts the grades it has.
 */
export function planGpa(
  doc: Pick<FourYearDoc, "entries" | "grades">,
  lookup: FourYearCourses,
  statusOf: StatusOf,
  options: PlanGpaOptions = {},
): GpaResult {
  const { include = "done", upTo } = options;
  return gpaOf(
    doc,
    doc.entries.filter(
      (e) =>
        (include === "all" || statusOf(e.term) !== "planned") &&
        (upTo === undefined || compareFourYearTerms(e.term, upTo) <= 0),
    ),
    lookup,
  );
}

/**
 * "3.85", or "—" with nothing graded. Rounded to two places like every other
 * GPA on Terpsicle (PlanetTerp's averages), though UMD's transcript prints
 * three; `GpaResult.gpa` keeps the exact number.
 */
export function formatPlanGpa(gpa: number | null): string {
  return gpa === null ? "—" : formatGpa(gpa);
}
