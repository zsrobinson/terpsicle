import { z } from "zod";

// An old course link (`/courses/CMSC131?view=grades`): it redirects to the
// course's drill-in in Schedule (docs/PRODUCT-MODEL.md §2.6), and the view
// it names is where in the panel to land. Only primitives, since the route
// tree carries this schema to every page. A bad value is dropped, so an old
// or mistyped link still opens the course.

export const COURSE_LINK_VIEWS = [
  "sections",
  "instructors",
  "grades",
  "about",
] as const;

export const CourseLinkViewSchema = z.enum(COURSE_LINK_VIEWS);
export type CourseLinkView = z.infer<typeof CourseLinkViewSchema>;

export const CourseLinkSearchSchema = z.object({
  /** Where in the course to land; absent means its top (Sections). */
  view: CourseLinkViewSchema.optional().catch(undefined),
  /** The same, as the course's own page (#390) spelled it. */
  tab: CourseLinkViewSchema.optional().catch(undefined),
});
export type CourseLinkSearch = z.infer<typeof CourseLinkSearchSchema>;
