import { z } from "zod";
import { TermIdSchema } from "./primitives";
import { ReviewBandSchema, ReviewSortSchema } from "./reviews";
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
 * - `rating`: only the reviews in one band (`ReviewBandSchema`).
 * - `term`: the one term the grades are of, where they're known by term.
 */
export const ReviewsPageSearchSchema = z.object({
  course: searchParam(z.string().max(12)),
  write: searchParam(z.string().max(120)),
  /** The reviews' order; absent is `latest`. Each order is a page of its own. */
  sort: searchParam(ReviewSortSchema),
  rating: searchParam(ReviewBandSchema),
  term: searchParam(TermIdSchema),
});
export type ReviewsPageSearch = z.infer<typeof ReviewsPageSearchSchema>;
