import { cn } from "cn";
import type { ComponentProps, ReactNode } from "react";

// A group of things on a page, under the page's title (docs/COHESION.md §3,
// Phase 2): a hairline on top and a heading, never a box. Settings'
// Account, Reviews' Grades, Export's checklist. It's the weakest grouping
// that works (UX-PRINCIPLES §2); a box is for a `Card`, which you press.
//
// Named PageSection, not Section: a section is a course's offering
// (CONTEXT.md).

/**
 * Each size's title, a step up from what it heads: on a reading page, larger
 * type carries the hierarchy (docs/DESIGN.md §7.8). An app page's sections
 * sit between its `h1` (`text-lg`) and their 14px content; a page of words'
 * at 18px, between its 20px `h1` and its rows' 16px main lines (RULES §4).
 * One nested in another (`h3`) is its content's size, set apart by weight
 * alone. `src/components/design-tokens.test.ts` holds these to the type scale.
 */
export const PAGE_SECTION_TITLE = {
  page: "emph-heading text-base",
  reading: "emph-heading text-lg",
  prose: "emph-heading text-lg",
  nested: "emph-heading text-sm",
} as const;

/**
 * Long-form words on a page of words (Privacy, Terms of use, Reviews' policy, AI
 * agents): the 16px step at its own leading, in ink (docs/RULES.md §4).
 */
export const PAGE_PROSE = "text-base text-fg";

/**
 * A section's one link at its right, in `aside` ("View schedule"): the
 * quiet thing beside the heading, 14px and muted, ink on hover, on the
 * heading's baseline. Home's parts and Reviews' sections share it.
 */
export const SECTION_LINK =
  "hit inline-flex items-center gap-1 whitespace-nowrap text-muted text-sm transition-colors hover:text-fg";

export function PageSection({
  id,
  title,
  mark,
  aside,
  headingLevel = 2,
  size = "page",
  children,
  className,
  ...rest
}: Omit<ComponentProps<"section">, "title" | "children"> & {
  /**
   * A link target (`/page#part`). On the section itself: a wrapper
   * would make it its parent's first child, which drops its rule.
   */
  id?: string;
  title: ReactNode;
  /**
   * The product's mark before the title, where a section shows a piece of
   * another product (docs/DESIGN.md §7.9): its `IntegrationLabel`,
   * `iconOnly`. The kit sets its 6px before the words, so every section
   * wearing one sets it alike.
   */
  mark?: ReactNode;
  /** Muted words or one quiet control at the label's right ("3 watching"). */
  aside?: ReactNode;
  /** `h2` under a page's `h1`; `h3` inside another section. */
  headingLevel?: 2 | 3;
  /**
   * `reading`: a page of words' (`ProductPage` width `text` or `wide`):
   * the `page` title, and no rule: sections stand apart by the page's
   * space alone (docs/RULES.md §8). `prose`: a long-form page's (Privacy,
   * Terms of use), its title a step over its 16px words, at 18px.
   */
  size?: "page" | "reading" | "prose";
  children: ReactNode;
  className?: string;
}) {
  const Heading = `h${headingLevel}` as const;
  return (
    <section
      {...rest}
      id={id}
      className={cn(
        // A rule between sections; the first one in its column, or the one
        // right under a page header, has the header's rule (or its
        // container's edge) above it already.
        size === "page"
          ? "@container/section flex flex-col gap-2 border-hairline border-t pt-3 first:border-t-0 first:pt-0 [[data-slot=page-header]+&]:border-t-0 [[data-slot=page-header]+&]:pt-0"
          : // A page of words' sections stand apart by space alone (owner,
            // 2026-09-30: "we don't need a hairline on top of courses/grades").
            "@container/section flex flex-col gap-3",
        className,
      )}
    >
      <div
        className={cn(
          // A section narrower than 19rem (a phone at 320) puts the aside
          // under the title rather than squeezing it onto two lines (RULES
          // §12). By the section's width, never its content's, so words
          // arriving late never move what's below. Not 22rem: Home's side
          // column (about 342px) then set its "View …" under the title while
          // the main column set it beside (review round 21).
          "flex items-baseline justify-between gap-3 @max-[19rem]/section:flex-col @max-[19rem]/section:items-start @max-[19rem]/section:gap-1",
        )}
      >
        <Heading
          className={
            PAGE_SECTION_TITLE[
              size === "page" && headingLevel === 3 ? "nested" : size
            ]
          }
        >
          {mark ? <span className="mr-1.5">{mark}</span> : null}
          {title}
        </Heading>
        {aside ? (
          <div
            className={cn(
              size === "page" ? "emph-meta" : "emph-secondary text-sm",
              // Under the title, never wider than the section: at 200% text
              // a Reviews list's two pickers ran 150px past a phone's edge.
              "@max-[19rem]/section:max-w-full",
            )}
          >
            {aside}
          </div>
        ) : null}
      </div>
      {children}
    </section>
  );
}
