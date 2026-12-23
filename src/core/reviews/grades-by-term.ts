import { addGradeCounts } from "../grades/grades";
import type { GradeCounts, InstructorId, TermId } from "../schema";

// A course's grades a term at a time, which is how PlanetTerp's own grade
// page lets you read them ("how did last fall go?"). A page shows its term
// filter only where these are known.

/** One instructor's grades in a course in one term. */
export interface TermGrades {
  termId: TermId;
  instructorId: InstructorId;
  counts: GradeCounts;
}

/** Every term the grades have, newest first. */
export function gradeTerms(rows: readonly TermGrades[]): TermId[] {
  return [...new Set(rows.map((r) => r.termId))].sort((a, b) =>
    b.localeCompare(a),
  );
}

/** One term's grades, whoever taught it; null when there are none. */
export function gradesInTerm(
  rows: readonly TermGrades[],
  termId: TermId,
): GradeCounts | null {
  const found = rows.filter((r) => r.termId === termId);
  return found.length > 0 ? addGradeCounts(found.map((r) => r.counts)) : null;
}
