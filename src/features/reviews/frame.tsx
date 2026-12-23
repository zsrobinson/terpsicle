import { Link } from "@tanstack/react-router";
import { type ReactNode, useEffect } from "react";
import { initAnalytics, track } from "~/lib/analytics";
import { ProductPage } from "~/ui/product-page";
import { useDemo } from "./site";

// The frame of Terpsicle Reviews' pages (V2 §1.1): the reading column every
// page of words shares (~/ui/product-page), with its footer. Reviews is the
// one product meant to be read on its own, arriving from a search engine, so
// it reads as a public website rather than a dashboard (owner, 2026-09-28):
// the bar stays at the top as you scroll, with no rule under it until you do,
// so the page first reads as one piece. Its title and sections are set like
// Settings' and Home's, so moving between them moves nothing. Past the front
// door the bar has the search (owner, 2026-09-29; ~/features/site/app-frame).

export type ReviewsPageName = "home" | "instructor" | "course";

export function ReviewsFrame({
  page,
  wide = false,
  children,
}: {
  /** Counted as a page view; left out on /reviews/mine and the policy. */
  page?: ReviewsPageName;
  /**
   * Two columns from `lg` (owner, 2026-09-29): the front door, and an
   * instructor's or a course's page. The rest stay one reading column.
   */
  wide?: boolean;
  children: ReactNode;
}) {
  const demo = useDemo() !== null;
  useEffect(() => {
    void initAnalytics();
    // A look round the demo isn't someone reading reviews.
    if (page && !demo) track("reviews_page_viewed", { page });
  }, [page, demo]);
  return (
    <ProductPage width={wide ? "wide" : "text"} footer>
      {demo ? <DemoNote /> : null}
      {children}
    </ProductPage>
  );
}

/** What the demo is, once, in one quiet line over the page. */
function DemoNote() {
  return (
    <p className="text-muted text-sm">
      A demo: real ratings and grades, sample reviews. Nothing you write is
      saved.{" "}
      <Link to="/reviews" className={INLINE_LINK}>
        Leave the demo
      </Link>
    </p>
  );
}

/** A link in a line of words, on every Reviews page. */
export const INLINE_LINK =
  "text-fg underline decoration-hairline-strong underline-offset-2 hover:decoration-fg";

/**
 * A section's one line of words (a `PanelNote`: "No reviews yet"), set like
 * the section's prose, right under its label. A panel's note pads itself
 * to sit among rows; on a page that padding reads as a gap.
 */
export const PAGE_NOTE = "p-0 text-sm";
