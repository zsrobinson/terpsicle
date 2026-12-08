import type { CatalogIndex } from "../catalog/catalog-index";
import type { Course, CourseCode, GenItem, Section } from "../schema";
import { itemsOverlap, sectionWeekItems } from "../time/week";

// What Generate says when no plan fits (docs/PRODUCT-MODEL.md §3, "Empty
// results"): how many courses every plan had to hold, and, when it's the
// whole story, the two that can never share a week ("CMSC351 and MATH240
// always overlap"). The one-click loosenings come from the generator
// (`relaxations`); this is only the sentence above them.

/** The courses every plan must hold: required courses, picks and wildcards. */
export function requiredCount(items: readonly GenItem[]): number {
  let n = 0;
  for (const item of items)
    if (item.kind === "pick") n += item.count;
    else if (item.kind === "wildcard") n += item.required ? item.count : 0;
    else if (item.required) n += 1;
  return n;
}

/** A required course's sections, as the form restricts them. */
function sectionsOf(
  item: Extract<GenItem, { kind: "course" }>,
  course: Course,
): readonly Section[] {
  const only = item.sections;
  return only
    ? course.sections.filter((s) => only.includes(s.code))
    : course.sections;
}

function sectionsOverlap(
  a: { code: CourseCode; section: Section },
  b: { code: CourseCode; section: Section },
): boolean {
  const left = sectionWeekItems(a.code, a.section);
  const right = sectionWeekItems(b.code, b.section);
  return left.some((x) => right.some((y) => itemsOverlap(x, y)));
}

/**
 * Two required courses that can't share a week: every section of one meets
 * at the same time as every section of the other. The first such pair in
 * the form's order, or null. A section with no set times overlaps nothing,
 * so a course that has one is never half of a pair.
 */
export function alwaysOverlapping(
  items: readonly GenItem[],
  index: CatalogIndex,
): readonly [CourseCode, CourseCode] | null {
  const required = items.flatMap((item) => {
    if (item.kind !== "course" || !item.required) return [];
    const course = index.courses.get(item.courseCode);
    const sections = course ? sectionsOf(item, course) : [];
    return sections.length > 0 ? [{ code: item.courseCode, sections }] : [];
  });
  for (let i = 0; i < required.length; i++)
    for (let j = i + 1; j < required.length; j++) {
      const a = required[i];
      const b = required[j];
      if (!a || !b) continue;
      const always = a.sections.every((sa) =>
        b.sections.every((sb) =>
          sectionsOverlap(
            { code: a.code, section: sa },
            { code: b.code, section: sb },
          ),
        ),
      );
      if (always) return [a.code, b.code];
    }
  return null;
}
