import type { CourseCode, TermId } from "../schema";
import type {
  FourYearCourseEntry,
  FourYearDoc,
  FourYearEntry,
} from "../schema/four-year";
import { countsAsCode, type FourYearCourses } from "./course-lookup";
import { earnedNothing } from "./credits";
import {
  compareFourYearTerms,
  isSemester,
  nextSemester,
  semesterIds,
} from "./terms";

// Prerequisite checks (docs/V3.md §2.8) on the course index's parsed groups.
// Information only: nothing blocks a move. Each group needs one of its codes
// (or a cross-listed equivalent) in an earlier column; a course's own term
// counts only where Testudo says you may take it at the same time ("or be
// concurrently enrolled in GEOL100"). Placeholders satisfy nothing, and
// credit entries only what they're said to count as.

/** Whether a course in the plan meets a group: one of its codes, or cross-listed with one. */
export function meetsGroup(
  code: CourseCode,
  group: readonly CourseCode[],
  lookup: FourYearCourses,
): boolean {
  if (group.includes(code)) return true;
  const own = lookup.courses.get(code)?.crossListings ?? [];
  if (own.some((c) => group.includes(c))) return true;
  return group.some((g) =>
    (lookup.courses.get(g)?.crossListings ?? []).includes(code),
  );
}

/**
 * Codes that only name a placement: "math eligibility of MATH120 or higher",
 * "Math placement of STAT100 or higher". The placement exam meets it, or any
 * later math course, and a plan knows neither.
 */
export function placementCodes(sentence: string | null): Set<CourseCode> {
  const out = new Set<CourseCode>();
  for (const m of (sentence ?? "").matchAll(
    /\b(?:eligibility|placement) (?:of|for) ([A-Z]{4})\s?(\d{3}[A-Z]?)\b/gi,
  ))
    out.add(`${m[1]}${m[2]}`.toUpperCase());
  return out;
}

/**
 * A course's prerequisite groups, less any a math placement meets: "MATH107;
 * or must have math eligibility of MATH113 or higher" is met by most people
 * with neither course, so asking for one of them is wrong more often than
 * not. Nor is a course ever its own prerequisite.
 */
function prereqGroups(
  code: CourseCode,
  lookup: FourYearCourses,
): CourseCode[][] {
  const info = lookup.courses.get(code);
  const placement = placementCodes(info?.prerequisite ?? null);
  return (info?.prereqs.groups ?? [])
    .filter((group) => !group.some((c) => placement.has(c)))
    .map((group) => group.filter((c) => c !== code))
    .filter((group) => group.length > 0);
}

/**
 * Codes Testudo lets you take in the same semester: those after the word
 * "concurrent" in a clause (between semicolons or full stops), as in "Must
 * have completed or be concurrently enrolled in GEOL120 or GEOL100". Only
 * those: "Minimum grade of C- in MATH140; and … concurrently enrolled in
 * PHYS161" and "Must have completed CMSC132 and be concurrently enrolled in
 * CMSC216" still want MATH140 and CMSC132 first.
 */
export function concurrentCodes(sentence: string | null): Set<CourseCode> {
  const out = new Set<CourseCode>();
  if (!sentence) return out;
  for (const clause of sentence.split(/;|\.(?=\s)/)) {
    const at = clause.search(/concurrent/i);
    if (at < 0) continue;
    for (const m of clause
      .slice(at)
      .matchAll(/\b([A-Z]{4})\s?(\d{3}[A-Z]?)\b/g))
      out.add(`${m[1]}${m[2]}`);
  }
  return out;
}

/**
 * Whether `code` may meet a group from the course's own semester: one of the
 * codes Testudo lets you take at the same time, not just one beside them
 * ("completed CMSC131 or be concurrently enrolled in CMSC132").
 */
function meetsTogether(
  code: CourseCode,
  group: readonly CourseCode[],
  together: ReadonlySet<CourseCode>,
  lookup: FourYearCourses,
): boolean {
  return meetsGroup(
    code,
    group.filter((c) => together.has(c)),
    lookup,
  );
}

type Satisfier = { readonly entry: FourYearEntry; readonly code: CourseCode };

/**
 * Entries that can meet a prerequisite, as the course each counts as: every
 * course but ones whose grade earned nothing, and credit that counts as one.
 */
function satisfiers(
  doc: Pick<FourYearDoc, "entries" | "grades">,
  lookup: FourYearCourses,
): Satisfier[] {
  return doc.entries.flatMap((entry) => {
    const code = countsAsCode(lookup, entry);
    return code === null || earnedNothing(doc, entry) ? [] : [{ entry, code }];
  });
}

/** The groups of an entry's prerequisites that no earlier column meets. */
export function unmetPrereqGroups(
  doc: Pick<FourYearDoc, "entries" | "grades">,
  entry: FourYearCourseEntry,
  lookup: FourYearCourses,
): CourseCode[][] {
  const groups = prereqGroups(entry.code, lookup);
  if (groups.length === 0) return [];
  const together = concurrentCodes(
    lookup.courses.get(entry.code)?.prerequisite ?? null,
  );
  const others = satisfiers(doc, lookup).filter((s) => s.entry.id !== entry.id);
  return groups.filter(
    (group) =>
      !others.some((s) => {
        const order = compareFourYearTerms(s.entry.term, entry.term);
        return order === 0
          ? meetsTogether(s.code, group, together, lookup)
          : order < 0 && meetsGroup(s.code, group, lookup);
      }),
  );
}

/**
 * The first fall or spring where every group is met by an earlier column:
 * the semester after each group's earliest course (or that course's own
 * semester, where it may be taken at the same time), the latest of them. Null
 * when a group has no course in the plan at all.
 */
export function firstSemesterMeetingPrereqs(
  doc: Pick<FourYearDoc, "entries" | "grades" | "firstTermId">,
  entry: FourYearCourseEntry,
  lookup: FourYearCourses,
): TermId | null {
  const groups = prereqGroups(entry.code, lookup);
  const together = concurrentCodes(
    lookup.courses.get(entry.code)?.prerequisite ?? null,
  );
  const others = satisfiers(doc, lookup).filter((s) => s.entry.id !== entry.id);
  const first = semesterIds(doc.firstTermId, 1)[0] ?? null;
  if (first === null) return null;
  let target: TermId = first;
  for (const group of groups) {
    let need: TermId | null = null;
    for (const { entry: e, code } of others) {
      if (!meetsGroup(code, group, lookup)) continue;
      const from: TermId =
        e.term === "before"
          ? first
          : isSemester(e.term) && meetsTogether(code, group, together, lookup)
            ? e.term
            : nextSemester(e.term);
      if (need === null || compareFourYearTerms(from, need) < 0) need = from;
    }
    if (need === null) return null;
    if (compareFourYearTerms(need, target) > 0) target = need;
  }
  return target;
}
