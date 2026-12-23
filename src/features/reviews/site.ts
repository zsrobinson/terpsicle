import { createContext, useContext } from "react";
import type { StoreApi } from "zustand";
import type { CourseCode, ReviewId } from "~/core/schema";
import type { Reader } from "./data";
import type { ReviewsState } from "./reviews-store";

// Which Reviews a page is in: the real one, or the walkable demo at
// /reviews/demo, which is the same pages over a store, a reader and an API of
// its own (docs/decisions.md, "A demo of Reviews at /reviews/demo"). A page
// asks here only for what differs: where a link goes, which courses have a
// page, and what's a sample.

export interface ReviewsDemo {
  store: StoreApi<ReviewsState>;
  /** The recorded files, for what loads after the page (search, titles). */
  reader: Reader;
  /** Whether the demo has a course's page: a class of yours may be elsewhere. */
  hasCourse: (code: CourseCode) => Promise<boolean>;
  /** Whether a review's a sample: every one of them says so. */
  isSample: (id: ReviewId) => boolean;
  /** Courses with samples to read, for a page that has none. */
  sampled: readonly CourseCode[];
}

export const ReviewsDemoContext = createContext<ReviewsDemo | null>(null);

/** The demo this page is part of; null in the real Reviews. */
export function useDemo(): ReviewsDemo | null {
  return useContext(ReviewsDemoContext);
}

/** Whether an address is one of the demo's pages. */
export function isReviewsDemo(path: string): boolean {
  return path === "/reviews/demo" || path.startsWith("/reviews/demo/");
}

const ROUTES = {
  home: "/reviews",
  /** A course's or an instructor's page. */
  page: "/reviews/$slug",
  mine: "/reviews/mine",
  policy: "/reviews/policy",
} as const;

/**
 * The demo's twins of those addresses. Each takes the same params and
 * search as its real one, so a link is typed once, as the real one.
 */
const DEMO_ROUTES = {
  home: "/reviews/demo",
  page: "/reviews/demo/$slug",
  mine: "/reviews/demo/mine",
  policy: "/reviews/demo/policy",
} as unknown as typeof ROUTES;

/** Reviews' addresses, in the Reviews this page is part of. */
export function useReviewsRoutes(): typeof ROUTES {
  return useDemo() ? DEMO_ROUTES : ROUTES;
}
