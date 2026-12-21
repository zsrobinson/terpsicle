import type { ReviewsDemoCourse } from "~/core/reviews";
import recorded from "~/fixtures/reviews-demo/course.json";

// What /reviews/demo shows (docs/decisions.md, "A demo of Reviews at
// /reviews/demo"), in production too: a course recorded from PlanetTerp, and
// sample reviews. Only that page's own chunk loads it.

/**
 * Recorded and checked by scripts/record-reviews-demo.ts, and again by a
 * test, so the page doesn't parse it as it draws. TypeScript reads a tuple
 * in JSON as an array.
 */
export const DEMO_COURSE = recorded as unknown as ReviewsDemoCourse;

export {
  SAMPLE_REVIEWS,
  SAMPLE_YOURS,
} from "~/fixtures/reviews-demo/samples";
