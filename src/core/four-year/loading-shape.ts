import type { FourYearDoc, FourYearTerm } from "../schema/four-year";
import { gradeCountsInGpa } from "./gpa";
import type { StatusOf } from "./status";
import { entriesInTerm, fourYearColumns, isSemester, yearsOf } from "./terms";

// What Plan's loading cards need to know of a plan to stand where it will
// (~/components/workbench/semesters-skeleton).

/**
 * What a semester shows of its grades: 0 none, 1 its rows' grade column
 * (it's under way or over), 2 its GPA beside its credits too.
 */
export function gradesShown(
  doc: Pick<FourYearDoc, "entries" | "grades">,
  term: FourYearTerm,
  statusOf: StatusOf,
): 0 | 1 | 2 {
  const entries = entriesInTerm(doc, term);
  const graded = entries.some((entry) => {
    const grade = doc.grades[entry.id];
    return grade !== undefined && gradeCountsInGpa(grade);
  });
  if (graded) return 2;
  return term === "before" || statusOf(term) === "planned" ? 0 : 1;
}

/**
 * How many courses each list on the grid holds, and what each semester shows
 * of its grades: Before UMD, then the fall and spring of its first four
 * years. A year with only one of them, or with a winter or summer too, isn't
 * the two cards a loading year draws, so none from there on. A semester in
 * `lines` has a line about its schedule under them, as tall as a course.
 */
export function semesterCounts(
  doc: Pick<FourYearDoc, "firstTermId" | "entries" | "grades">,
  statusOf: StatusOf,
  lines: { has: (term: FourYearTerm) => boolean } = new Set(),
): { before: number; courses: number[]; grades: number[] } {
  const semesters: FourYearTerm[] = [];
  for (const { terms } of yearsOf(fourYearColumns(doc)).slice(0, 4)) {
    if (terms.length !== 2 || !terms.every(isSemester)) break;
    semesters.push(...terms);
  }
  return {
    before: entriesInTerm(doc, "before").length,
    courses: semesters.map(
      (term) => entriesInTerm(doc, term).length + (lines.has(term) ? 1 : 0),
    ),
    grades: semesters.map((term) => gradesShown(doc, term, statusOf)),
  };
}
