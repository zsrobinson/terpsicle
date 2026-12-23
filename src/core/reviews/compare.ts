import { type CombinedRating, combineRatings } from "./combine";
import type { CourseInstructorRow } from "./pages";

// "Who should I take this with?": a course's instructors, the ones you can
// register for apart from the rest, in the order you ask for.

export const COMPARE_ORDERS = ["reviewed", "rating", "gpa"] as const;
export type CompareOrder = (typeof COMPARE_ORDERS)[number];

/** Fewer reviews than this don't lead by rating: one 5 isn't the best teacher. */
const ENOUGH_REVIEWS = 5;

/** Both sources' numbers for one instructor, every course of theirs. */
export function instructorRating(
  row: Pick<CourseInstructorRow, "planetTerp" | "terpsicle">,
): CombinedRating {
  return combineRatings([
    {
      source: "planetterp",
      rating: row.planetTerp?.rating ?? null,
      reviewCount: row.planetTerp?.reviewCount ?? 0,
    },
    {
      source: "terpsicle",
      rating: row.terpsicle?.rating ?? null,
      reviewCount: row.terpsicle?.reviewCount ?? 0,
    },
  ]);
}

const reviews = (row: CourseInstructorRow) => instructorRating(row).reviewCount;
const rating = (row: CourseInstructorRow) => instructorRating(row).rating;

const byName = (a: CourseInstructorRow, b: CourseInstructorRow) =>
  a.name.localeCompare(b.name);

/** Highest first, the ones without a number last. */
const highest = (a: number | null, b: number | null) =>
  a === b ? 0 : a === null ? 1 : b === null ? -1 : b - a;

const ORDERS: Record<
  CompareOrder,
  (a: CourseInstructorRow, b: CourseInstructorRow) => number
> = {
  reviewed: (a, b) => reviews(b) - reviews(a),
  rating: (a, b) =>
    Number(reviews(b) >= ENOUGH_REVIEWS) -
      Number(reviews(a) >= ENOUGH_REVIEWS) || highest(rating(a), rating(b)),
  gpa: (a, b) => highest(a.gpa, b.gpa),
};

export interface ComparedInstructors {
  /** Teaching it in the page's term. */
  teaching: CourseInstructorRow[];
  /** Taught it before. */
  before: CourseInstructorRow[];
}

export function compareInstructors(
  rows: readonly CourseInstructorRow[],
  order: CompareOrder,
): ComparedInstructors {
  const sorted = [...rows].sort(
    (a, b) => ORDERS[order](a, b) || reviews(b) - reviews(a) || byName(a, b),
  );
  const before = sorted.filter((r) => !r.teaching);
  return {
    teaching: sorted.filter((r) => r.teaching),
    before:
      order === "reviewed"
        ? // Newest first: someone who taught it last fall may be back.
          before.sort(
            (a, b) =>
              (b.lastTermId ?? "").localeCompare(a.lastTermId ?? "") ||
              reviews(b) - reviews(a) ||
              byName(a, b),
          )
        : before,
  };
}
