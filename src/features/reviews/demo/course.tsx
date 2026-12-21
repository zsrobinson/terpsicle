import type { ReviewsDemoCourse } from "~/core/reviews";
import { Badge } from "~/ui/badge";
import recorded from "./data/course.json";

// What every part of the demo shares: its course, and the words that say
// its reviews are samples and its reports go nowhere.

/**
 * Data in the repo, not a boundary: scripts/record-reviews-demo.ts parsed it
 * with `ReviewsDemoCourseSchema` as it wrote it, and demo-page.test.tsx
 * parses it again, so the cast is safe and the page doesn't parse as it
 * draws. TypeScript reads a tuple in JSON as an array, hence `unknown`.
 */
export const COURSE = recorded as unknown as ReviewsDemoCourse;

/** On every review here: it's sample text, wherever it's quoted from. */
export const SAMPLE = <Badge className="text-muted">Sample</Badge>;

/** Reports go nowhere, and say so. */
export const REPORT_NOWHERE = async () =>
  "This is a demo, so nothing was sent. For real, a moderator would look at it.";
