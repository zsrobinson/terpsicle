import { type ReactNode, useState } from "react";
import { createReviewsStore } from "../reviews-store";
import { type ReviewsDemo, ReviewsDemoContext } from "../site";
import {
  demoClient,
  demoReader,
  hasCourse,
  isSample,
  sampledCourses,
} from "./api";

/** Reviews' own pages, over the recorded numbers and the samples. */
export function ReviewsDemoProvider({ children }: { children: ReactNode }) {
  const [demo] = useState<ReviewsDemo>(() => ({
    store: createReviewsStore(() => demoClient),
    reader: demoReader,
    hasCourse,
    isSample,
    sampled: sampledCourses(),
  }));
  return <ReviewsDemoContext value={demo}>{children}</ReviewsDemoContext>;
}
