import { z } from "zod";
import {
  CourseCodeSchema,
  DeptCodeSchema,
  GradeCountsSchema,
  InstructorNameSchema,
  InstructorSchema,
  InstructorSlugSchema,
  IsoDateTimeSchema,
  PlanetTerpTotalsSchema,
  TermIdSchema,
} from "~/core/schema";

// The demo's numbers as recorded (scripts/record-reviews-demo.ts): what our
// own published files hold for a few departments, without what Reviews never
// reads. `../files.ts` turns them back into those files, so the demo's pages
// load through the very loaders the real ones do.

/** Counts, how many semesters they're from, and the newest of them. */
const GradesSchema = z.tuple([
  GradeCountsSchema,
  z.number().int().min(1),
  TermIdSchema,
]);

export const DemoDeptSchema = z.strictObject({
  dept: DeptCodeSchema,
  /** Slug → [name, type, rating, reviews]. */
  instructors: z.record(
    InstructorSlugSchema,
    z.tuple([
      InstructorSchema.shape.name,
      InstructorSchema.shape.type,
      InstructorSchema.shape.rating,
      InstructorSchema.shape.reviewCount,
    ]),
  ),
  /** Testudo's name, normalized → slug. */
  names: z.record(z.string().min(1), InstructorSlugSchema),
  courses: z.array(
    z.strictObject({
      code: CourseCodeSchema,
      title: z.string().min(1),
      credits: z.tuple([z.number(), z.number()]),
      /** Who teaches it in the index's `term`; absent when it isn't offered. */
      teaching: z.array(InstructorNameSchema).optional(),
      /** Who taught it in the terms after PlanetTerp's newest grades. */
      since: z.record(TermIdSchema, z.array(InstructorNameSchema)).optional(),
      grades: GradesSchema.nullable(),
      byInstructor: z.record(InstructorSlugSchema, GradesSchema),
    }),
  ),
});
export type DemoDept = z.infer<typeof DemoDeptSchema>;

export const DemoIndexSchema = z.strictObject({
  recordedAt: IsoDateTimeSchema,
  /** The term people were registering for. */
  term: TermIdSchema,
  gradesThrough: TermIdSchema,
  latestReviewAt: IsoDateTimeSchema.nullable(),
  totals: PlanetTerpTotalsSchema,
});
export type DemoIndex = z.infer<typeof DemoIndexSchema>;

/** What only one course has: its own rating, and its grades by term. */
export const DemoCourseExtraSchema = z.strictObject({
  code: CourseCodeSchema,
  /** Over every PlanetTerp review of the course. */
  rating: z.strictObject({
    rating: z.number().min(1).max(5),
    reviewCount: z.number().int().min(1),
  }),
  byTerm: z.array(
    z.tuple([TermIdSchema, InstructorSlugSchema, GradeCountsSchema]),
  ),
});
