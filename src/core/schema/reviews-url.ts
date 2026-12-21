import { z } from "zod";
import { InstructorSlugSchema, TermIdSchema } from "./primitives";
import { ReviewSortSchema } from "./reviews";
import { searchParam } from "./schedule-url";

// Terpsicle Reviews' search params. As with the scheduler's, a bad value is
// dropped, never an error, and text the router reads as a number (`?q=351`)
// comes back as text.

/** `/reviews?q=`: the search's text (a department's code browses it). */
export const ReviewsHomeSearchSchema = z.object({
  q: searchParam(z.string().max(200)),
});
export type ReviewsHomeSearch = z.infer<typeof ReviewsHomeSearchSchema>;

/**
 * `/reviews/$slug`, an instructor's or a course's page:
 * - `course`: an instructor's page narrowed to one course. Checked as a
 *   course code by the loader, which ignores anything else.
 * - `write`: opens the review form, "1" on an instructor's page, or who
 *   taught you on a course's ("Review your classes" links here).
 * - `sort`: the reviews' order (`ReviewSortSchema`).
 */
export const ReviewsPageSearchSchema = z.object({
  course: searchParam(z.string().max(12)),
  write: searchParam(z.string().max(120)),
  /** The reviews' order; absent is `latest`. Each order is a page of its own. */
  sort: searchParam(ReviewSortSchema),
});
export type ReviewsPageSearch = z.infer<typeof ReviewsPageSearchSchema>;

/** The demo's rating filter: 4 and up, 3 to 3.5, under 3. */
export const ReviewsDemoRatingSchema = z.enum(["high", "middle", "low"]);
export type ReviewsDemoRating = z.infer<typeof ReviewsDemoRatingSchema>;

/**
 * `/reviews/demo`, one course's page:
 * - `instructor`, `term`: whose grades and reviews show, and from when.
 * - `rating`, `sort`: the reviews alone.
 * - `open`: the instructor whose view is open beside the course.
 * - `write`: the review form is open, "1" or on an instructor's slug.
 * - `yours`: your own reviews in the list's place.
 */
export const ReviewsDemoSearchSchema = z.object({
  instructor: searchParam(InstructorSlugSchema),
  term: searchParam(TermIdSchema),
  rating: searchParam(ReviewsDemoRatingSchema),
  sort: searchParam(ReviewSortSchema),
  open: searchParam(InstructorSlugSchema),
  write: searchParam(z.string().max(120)),
  yours: searchParam(z.literal("1")),
});
export type ReviewsDemoSearch = z.infer<typeof ReviewsDemoSearchSchema>;
