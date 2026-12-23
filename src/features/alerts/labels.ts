// Names for what a seat watch is on, from the ids alone (Settings loads
// without the catalog).

import { scheduleCourseLocation } from "~/core/routing/course-link";
import { parseSectionKey, type TermId } from "~/core/schema";

export { termLabel } from "~/core/catalog";

/** "CMSC351-0101" → "CMSC351 0101". */
export function sectionLabel(sectionKey: string): string {
  const parsed = parseSectionKey(sectionKey);
  return parsed ? `${parsed.courseCode} ${parsed.sectionCode}` : sectionKey;
}

/**
 * Where this section's course opens in its term, as `Link` props; the term's
 * Courses for a key that can't be read.
 */
export function watchLocation(termId: TermId, sectionKey: string) {
  const parsed = parseSectionKey(sectionKey);
  return parsed
    ? scheduleCourseLocation(parsed.courseCode, termId)
    : { to: "/schedule/courses" as const, search: { term: termId } };
}
