import { spelledOut } from "../catalog/prereqs";
import type { CourseCode, TermId } from "../schema";
import type {
  FourYearCourseEntry,
  FourYearDoc,
  FourYearEntry,
} from "../schema/four-year";
import { countsAsCode, type FourYearCourses, versionOf } from "./course-lookup";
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

/**
 * Whether a course in the plan meets a group: one of its codes, another
 * version of one (CMSC250H for CMSC250), or cross-listed with one. `orHigher`
 * is the codes a later course of the department stands in for.
 */
export function meetsGroup(
  code: CourseCode,
  group: readonly CourseCode[],
  lookup: FourYearCourses,
  orHigher: ReadonlySet<CourseCode> = new Set(),
): boolean {
  const base = versionOf(lookup, code);
  const names = new Set(
    [code, base].flatMap((c) => [
      c,
      ...(lookup.courses.get(c)?.crossListings ?? []),
    ]),
  );
  return group.some(
    (g) =>
      names.has(g) ||
      (lookup.courses.get(g)?.crossListings ?? []).some((c) => names.has(c)) ||
      (orHigher.has(g) &&
        g.slice(0, 4) === code.slice(0, 4) &&
        code.slice(4, 7) >= g.slice(4, 7)),
  );
}

const codesIn = (text: string): CourseCode[] =>
  spelledOut(text).match(/\b[A-Z]{4}\d{3}[A-Z]?\b/g) ?? [];

/**
 * Codes a later course of the same department meets too: "MATH115 or
 * higher", "MATH115 (or higher)", and MATH107 and MATH110 beside "a higher
 * level math course".
 */
export function orHigherCodes(sentence: string | null): Set<CourseCode> {
  const named = (sentence ?? "").match(
    /\b[A-Z]{4}\s?\d{3}[A-Z]?,? \(?or higher\b/g,
  );
  return new Set([
    ...codesIn((named ?? []).join(" ")),
    ...(/\bhigher[- ]level math\b/i.test(sentence ?? "")
      ? codesIn(sentence ?? "").filter((c) => c.startsWith("MATH"))
      : []),
  ]);
}

/**
 * Codes that only name a placement: "math eligibility of MATH120 or higher",
 * "Math placement of STAT100 or higher", and what the placement rests on, "math
 * eligibility is based on the Math Placement Exam or successful completion of
 * MATH003". The placement exam meets it, or any later math course, and a plan
 * knows neither.
 */
export function placementCodes(sentence: string | null): Set<CourseCode> {
  const out = new Set<CourseCode>();
  for (const m of (sentence ?? "").matchAll(
    /\b(?:eligibility|placement) (?:of|for) ([A-Z]{4})\s?(\d{3}[A-Z]?)\b/gi,
  ))
    out.add(`${m[1]}${m[2]}`.toUpperCase());
  for (const [basis] of (sentence ?? "").matchAll(
    /\beligibility is based on\b[^;.]*/gi,
  ))
    for (const code of codesIn(basis)) out.add(code);
  return out;
}

/**
 * Codes a language placement stands in for: "SPAN103; or must have appropriate
 * World Language Placement (WLP) score". What comes after it is still asked for.
 */
export function languagePlacementCodes(
  sentence: string | null,
): Set<CourseCode> {
  const said = sentence ?? "";
  const at = said.search(/\bworld language placement\b/i);
  return new Set(at < 0 ? [] : codesIn(said.slice(0, at)));
}

/**
 * A course's prerequisite groups, less any a placement meets: "MATH107;
 * or must have math eligibility of MATH113 or higher" is met by most people
 * with neither course, so asking for one of them is wrong more often than
 * not. A language placement's course is asked for only when it's in the plan:
 * then the person isn't placing past it. Nor is a course ever its own
 * prerequisite.
 */
function prereqGroups(
  code: CourseCode,
  lookup: FourYearCourses,
  others: readonly Satisfier[],
): CourseCode[][] {
  const info = lookup.courses.get(code);
  const placement = placementCodes(info?.prerequisite ?? null);
  const language = languagePlacementCodes(info?.prerequisite ?? null);
  return (info?.prereqs.groups ?? [])
    .filter(
      (group) =>
        !group.some((c) => placement.has(c)) &&
        (!group.some((c) => language.has(c)) ||
          others.some((s) => meetsGroup(s.code, group, lookup))),
    )
    .map((group) => group.filter((c) => c !== code))
    .filter((group) => group.length > 0);
}

/**
 * Codes Testudo lets you take in the same semester: those after the word
 * "concurrent" in a clause (between semicolons or full stops), as in "Must
 * have completed or be concurrently enrolled in GEOL120 or GEOL100". Only
 * those: "Minimum grade of C- in MATH140; and … concurrently enrolled in
 * PHYS161" and "Must have completed CMSC132 and be concurrently enrolled in
 * CMSC216" still want MATH140 and CMSC132 first. "Co-requisite: ENME332" says the
 * same, and "BCHM461 must be completed or in progress" the other way round.
 */
export function concurrentCodes(sentence: string | null): Set<CourseCode> {
  const out = new Set<CourseCode>();
  if (!sentence) return out;
  for (const clause of sentence.split(/;|\.(?=\s)/)) {
    const at = /\bcompleted or in progress\b/i.test(clause)
      ? 0
      : clause.search(/concurrent|\bco-?requisite/i);
    if (at < 0) continue;
    for (const code of codesIn(clause.slice(at))) out.add(code);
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
  { together, orHigher }: Sentence,
  lookup: FourYearCourses,
): boolean {
  return meetsGroup(
    code,
    group.filter((c) => together.has(c)),
    lookup,
    orHigher,
  );
}

/** What a course's prerequisite sentence says about the codes it names. */
type Sentence = {
  readonly together: ReadonlySet<CourseCode>;
  readonly orHigher: ReadonlySet<CourseCode>;
};

function sentenceOf(code: CourseCode, lookup: FourYearCourses): Sentence {
  const sentence = lookup.courses.get(code)?.prerequisite ?? null;
  return {
    together: concurrentCodes(sentence),
    orHigher: orHigherCodes(sentence),
  };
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
  const others = satisfiers(doc, lookup).filter((s) => s.entry.id !== entry.id);
  const groups = prereqGroups(entry.code, lookup, others);
  if (groups.length === 0) return [];
  const sentence = sentenceOf(entry.code, lookup);
  return groups.filter(
    (group) =>
      !others.some((s) => {
        const order = compareFourYearTerms(s.entry.term, entry.term);
        return order === 0
          ? meetsTogether(s.code, group, sentence, lookup)
          : order < 0 && meetsGroup(s.code, group, lookup, sentence.orHigher);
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
  const others = satisfiers(doc, lookup).filter((s) => s.entry.id !== entry.id);
  const groups = prereqGroups(entry.code, lookup, others);
  const sentence = sentenceOf(entry.code, lookup);
  const first = semesterIds(doc.firstTermId, 1)[0] ?? null;
  if (first === null) return null;
  let target: TermId = first;
  for (const group of groups) {
    let need: TermId | null = null;
    for (const { entry: e, code } of others) {
      if (!meetsGroup(code, group, lookup, sentence.orHigher)) continue;
      const from: TermId =
        e.term === "before"
          ? first
          : isSemester(e.term) && meetsTogether(code, group, sentence, lookup)
            ? e.term
            : nextSemester(e.term);
      if (need === null || compareFourYearTerms(from, need) < 0) need = from;
    }
    if (need === null) return null;
    if (compareFourYearTerms(need, target) > 0) target = need;
  }
  return target;
}
