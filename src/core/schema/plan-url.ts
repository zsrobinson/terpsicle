import { z } from "zod";
// Only primitives and the scheduler's param helpers: the route tree carries
// this schema to every page.
import {
  CourseCodeSchema,
  GenEdCodeSchema,
  LocalIdSchema,
  TermIdSchema,
} from "./primitives";
import { searchList } from "./schedule-url";

// Terpsicle Plan's URLs (docs/V3.md §1.1). Each view on the rail is a route
// (`/plan`, `/plan/search`, …: ~/core/routing/plan-location), and these
// search params ride along on all of them: the semester picked, and what's
// open in the sidebar, so Back, reload and a copied link land on the same
// view. A bad value is dropped, never an error. The router reads a numeric
// `?semester=` as a number, so each param takes text, numbers and booleans
// back as text.

const Text = z.union([z.string(), z.number(), z.boolean()]).transform(String);

function param<T extends z.ZodType<unknown, string>>(schema: T) {
  return Text.pipe(schema).optional().catch(undefined);
}

/**
 * Where Plan is: the three tools on its rail (Progress, Search, Problems,
 * as Schedule's first three), then Samples, a panel view opened from the
 * first visit and the plan's menu, and Import, a reading page of its own
 * (docs/PRODUCT-MODEL.md §2.1, the rail test). Samples is `templates` in
 * code (CONTEXT.md, "Template").
 */
export const PlanTabSchema = z.enum([
  "progress",
  "search",
  "problems",
  "templates",
  "import",
]);
export type PlanTab = z.infer<typeof PlanTabSchema>;

/**
 * A drill-in's own param, on top of the layout's: the view it's over
 * (`/plan/course/CMSC351?tab=search`), Progress when absent.
 */
export const PlanDrillSearchSchema = z.object({
  tab: param(PlanTabSchema),
});
export type PlanDrillSearch = z.infer<typeof PlanDrillSearchSchema>;

export const PlanSearchSchema = z.object({
  /** The semester picked: where "Add" puts a course, and the phone's page. */
  semester: param(z.union([TermIdSchema, z.literal("before")])),
  /**
   * A course open in the sidebar, as links before its route
   * (`/plan/course/$code`) had it: moved there on arrival.
   */
  course: param(CourseCodeSchema),
  /** AP, exam or transfer credit open in the sidebar (its entry id), over the view. */
  credit: param(LocalIdSchema),
  /** Search narrowed to the courses that can replace this placeholder block. */
  wildcard: param(LocalIdSchema),
  /**
   * Search's filter chips, as the scheduler's Search spells them
   * (`gened=DSHS,DSHU&credits=3&level=400`). A GenEd's "Find a course"
   * in Progress puts on one GenEd.
   */
  gened: searchList(GenEdCodeSchema),
  credits: searchList(z.string().regex(/^[1-5]$/)),
  level: searchList(z.string().regex(/^[1-8]00$/)),
  /** What's typed in Search; written with `replace` as you type. */
  q: param(z.string().max(100)),
});
export type PlanSearch = z.infer<typeof PlanSearchSchema>;

/**
 * Samples' own param (`/plan/samples?sample=cmsc-2026`): the sample picked,
 * which the semesters preview as ghosts until "Use this sample". `empty` is
 * Empty semesters. Only on Samples' route, so it never rides along to
 * another view.
 */
export const PlanSamplesSearchSchema = z.object({
  sample: param(z.string().regex(/^[a-z0-9-]{1,40}$/)),
});
export type PlanSamplesSearch = z.infer<typeof PlanSamplesSearchSchema>;

/**
 * `/plan/shared?plan=1.…`: a four-year plan someone shared, read-only
 * (DATA.md §8.2). The value is checked by its codec, which says what's wrong
 * with a bad one, so here it's only text of a sane length.
 */
export const PlanSharedSearchSchema = z.object({
  plan: param(z.string().min(1).max(12_000)),
});
export type PlanSharedSearch = z.infer<typeof PlanSharedSearchSchema>;
