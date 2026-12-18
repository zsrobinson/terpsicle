import type { CourseCode, SectionCode } from "~/core/schema";

/**
 * A section by its codes, "CMSC351 0101" in the codes' own face, as rows and
 * the week write it: for a title, where the codes aren't in a sentence.
 */
export function SectionName({
  courseCode,
  sectionCode,
}: {
  courseCode: CourseCode;
  /** None for a course with no section picked. */
  sectionCode?: SectionCode | null;
}) {
  return (
    <span className="ident">
      {sectionCode ? `${courseCode} ${sectionCode}` : courseCode}
    </span>
  );
}
