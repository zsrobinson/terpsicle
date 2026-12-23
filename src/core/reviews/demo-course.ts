import { z } from "zod";
import { addGradeCounts } from "../grades/grades";
import {
  CourseCodeSchema,
  type GradeCounts,
  GradeCountsSchema,
  InstructorSlugSchema,
  type ReviewSort,
  type ReviewsDemoRating,
  TermIdSchema,
} from "../schema";
import { compareReviews } from "./merge";

// Reviews' demo page (/reviews/demo): one course's real numbers, recorded
// once by scripts/record-reviews-demo.ts, and what its filters pick.

export const ReviewsDemoCourseSchema = z.strictObject({
  code: CourseCodeSchema,
  title: z.string().min(1),
  credits: z.number().int().min(1),
  /** The newest term in PlanetTerp's grades when this was recorded. */
  gradesThrough: TermIdSchema.nullable(),
  /** Over every PlanetTerp review of the course. */
  rating: z.number().min(1).max(5),
  reviewCount: z.number().int().min(1),
  /** Whoever taught it most recently first. */
  instructors: z
    .array(
      z.strictObject({
        slug: InstructorSlugSchema,
        name: z.string().min(1),
        rating: z.number().min(1).max(5).nullable(),
        reviewCount: z.number().int().min(0),
        /** The newest term they teach or taught this course in. */
        lastTaught: TermIdSchema,
        /** Everything of theirs in the department, by code. */
        courses: z.array(
          z.strictObject({ code: CourseCodeSchema, counts: GradeCountsSchema }),
        ),
      }),
    )
    .min(1),
  /** Newest term first. */
  grades: z
    .array(
      z.strictObject({
        termId: TermIdSchema,
        instructor: InstructorSlugSchema,
        counts: GradeCountsSchema,
      }),
    )
    .min(1),
});
export type ReviewsDemoCourse = z.infer<typeof ReviewsDemoCourseSchema>;
export type ReviewsDemoInstructor = ReviewsDemoCourse["instructors"][number];

export type GradesPick = {
  /** The filters as they hold: one the course doesn't know gives way. */
  readonly instructor: string | null;
  readonly term: string | null;
  readonly counts: GradeCounts;
  /** How many terms are in it. */
  readonly terms: number;
  /**
   * False for an instructor and a term they didn't teach it in: both
   * stay, as picked, and there are no grades to show.
   */
  readonly taught: boolean;
};

/**
 * The course's grades for one instructor, one term, both or everyone. An
 * instructor and a term they didn't teach it in both hold, with nothing in
 * them (`taught` false): a filter never quietly drops the other one. Only
 * an instructor or a term the course has no grades for at all gives way.
 */
export function pickGrades(
  course: Pick<ReviewsDemoCourse, "grades">,
  instructor: string | null,
  term: string | null,
): GradesPick {
  const who =
    instructor !== null &&
    course.grades.some((g) => g.instructor === instructor)
      ? instructor
      : null;
  const when =
    term !== null && course.grades.some((g) => g.termId === term) ? term : null;
  const rows = course.grades.filter(
    (g) =>
      (who === null || g.instructor === who) &&
      (when === null || g.termId === when),
  );
  return {
    instructor: who,
    term: when,
    counts: addGradeCounts(rows.map((g) => g.counts)),
    terms: new Set(rows.map((g) => g.termId)).size,
    taught: rows.length > 0,
  };
}

/** Whether an instructor has grades in the course in a term: taught it then. */
export function taughtIn(
  course: Pick<ReviewsDemoCourse, "grades">,
  instructor: string,
  term: string,
): boolean {
  return course.grades.some(
    (g) => g.instructor === instructor && g.termId === term,
  );
}

/** Every term the grades have, newest first. */
export function gradeTerms(course: Pick<ReviewsDemoCourse, "grades">) {
  return [...new Set(course.grades.map((g) => g.termId))].sort((a, b) =>
    b.localeCompare(a),
  );
}

const RATINGS: Record<ReviewsDemoRating, (rating: number) => boolean> = {
  high: (r) => r >= 4,
  middle: (r) => r >= 3 && r < 4,
  low: (r) => r < 3,
};

/** The reviews a set of filters leaves, in `sort`'s order. */
export function filterReviews<
  R extends {
    instructorId: string;
    termId: string | null;
    rating: number;
    createdMonth: string;
  },
>(
  reviews: readonly R[],
  {
    instructor,
    term,
    rating,
    sort,
  }: {
    instructor: string | null;
    term: string | null;
    rating: ReviewsDemoRating | null;
    sort: ReviewSort;
  },
): R[] {
  return reviews
    .filter(
      (r) =>
        (instructor === null || r.instructorId === instructor) &&
        (term === null || r.termId === term) &&
        (rating === null || RATINGS[rating](r.rating)),
    )
    .sort(compareReviews(sort));
}
