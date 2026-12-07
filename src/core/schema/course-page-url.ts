import { z } from "zod";

// A course's page (`/courses/CMSC131`): which of its views is open. Only
// primitives, since the route tree carries this schema to every page. A bad
// value is dropped, so an old or mistyped link still opens the page.

export const COURSE_PAGE_TABS = [
  "sections",
  "instructors",
  "grades",
  "about",
] as const;

export const CoursePageTabSchema = z.enum(COURSE_PAGE_TABS);
export type CoursePageTab = z.infer<typeof CoursePageTabSchema>;

export const CoursePageSearchSchema = z.object({
  /** Absent means Sections. */
  tab: CoursePageTabSchema.optional().catch(undefined),
});
export type CoursePageSearch = z.infer<typeof CoursePageSearchSchema>;
