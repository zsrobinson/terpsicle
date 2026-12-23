import { cn } from "cn";
import type { ReactNode } from "react";
import {
  type CombinedRating,
  combinedRatingWords,
  formatStars,
} from "~/core/reviews";
import { RADIUS } from "~/ui/radius";
import { StarMark, Stars } from "~/ui/stars";
import { WithTooltip } from "~/ui/tooltip";

// Ratings on the Reviews pages. The combined number (V2 §7.6) always carries
// its math: read out in full to screen readers, and on screen in a tooltip,
// which on a page's own figure a tap opens too (docs/COHESION.md, "Rating
// badges").

/**
 * "★ 4.2 (61)", with "4.2 from 61 reviews: …" on hover. Plain, since it's
 * always in a row that's a link: that row's tap leads to the page whose
 * figure opens the math.
 */
export function CombinedRatingBadge({
  combined,
}: {
  combined: CombinedRating;
}) {
  if (combined.rating === null)
    return <span className="text-faint">No reviews yet</span>;
  const words = combinedRatingWords(combined);
  return (
    <WithTooltip label={words}>
      <span className="tnum inline-flex items-center gap-1 text-muted">
        <StarMark />
        <span className="sr-only">{words}</span>
        <span aria-hidden="true">
          <span className="font-medium text-fg">
            {formatStars(combined.rating)}
          </span>{" "}
          ({combined.reviewCount.toLocaleString("en-US")})
        </span>
      </span>
    </WithTooltip>
  );
}

/**
 * The top of the narrow column: the page's one figure, set large in ink with
 * its stars and how many reviews it's from, level with the name beside it,
 * then the way to add yours (`children`, ./write-review). On a phone the
 * figure is at the left and the button at the right of one line. The math is
 * in its tooltip, which a tap opens too (owner, 2026-09-29: no notice or
 * source here). With no reviews there's no figure: the reviews say so.
 */
export function RatingAndWrite({
  combined,
  children,
}: {
  combined: CombinedRating;
  children: ReactNode;
}) {
  const { rating } = combined;
  return (
    // Beside the header from `lg`: down by the meta line over the title and
    // its 4px, so the number's line is the title's line, at the title's size.
    <div
      className={cn(
        "flex gap-x-4 gap-y-2 lg:mt-4 lg:flex-col lg:flex-nowrap lg:items-start lg:justify-start lg:gap-y-4 lg:pt-1",
        rating === null
          ? "flex-col items-start"
          : // Where large text leaves no room for both, the button is under it.
            "flex-wrap items-center justify-between",
      )}
    >
      {rating === null ? null : (
        <RatingFigure combined={combined} rating={rating} />
      )}
      {children}
    </div>
  );
}

function RatingFigure({
  combined,
  rating,
}: {
  combined: CombinedRating;
  rating: number;
}) {
  const words = combinedRatingWords(combined);
  const count = combined.reviewCount;
  return (
    <div className="flex items-start gap-3">
      {/* A button, so a finger's tap and the keyboard reach its math as a
          pointer's hover does: nothing is readable only on hover. */}
      <WithTooltip label={words} tap>
        <button
          type="button"
          aria-label={words}
          className={cn(
            "hit tnum font-semibold text-fg text-xl",
            RADIUS.control,
          )}
        >
          {formatStars(rating)}
        </button>
      </WithTooltip>
      <div className="flex min-w-0 flex-col gap-1">
        <Stars rating={rating} size={14} />
        <span className="tnum text-muted text-sm" data-testid="rating-math">
          from {count.toLocaleString("en-US")} review
          {count === 1 ? "" : "s"}
        </span>
      </div>
    </div>
  );
}

/** Five stars, filled to the rating: the kit's, for one review or the big number. */
export { Stars } from "~/ui/stars";
