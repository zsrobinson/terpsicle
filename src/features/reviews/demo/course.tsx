import { DEMO_COURSE } from "~/state/reviews-demo";
import { Badge } from "~/ui/badge";

// What every part of the demo shares: its course, and the words that say
// its reviews are samples and its reports go nowhere.

export const COURSE = DEMO_COURSE;

/** On every review here: it's sample text, wherever it's quoted from. */
export const SAMPLE = <Badge className="text-muted">Sample</Badge>;

/** Reports go nowhere, and say so. */
export const REPORT_NOWHERE = async () =>
  "This is a demo, so nothing was sent. For real, a moderator would look at it.";
