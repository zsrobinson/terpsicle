import { cn } from "cn";
import { useState } from "react";
import {
  type CombinedRating,
  combinedRatingWords,
  formatStars,
} from "~/core/reviews";
import { useIsMobile } from "~/hooks/use-media-query";
import { RADIUS } from "~/ui/radius";
import { Sheet, SheetTitle } from "~/ui/sheet";
import { StarMark, Stars } from "~/ui/stars";
import { WithTooltip } from "~/ui/tooltip";

// Ratings on the Reviews pages. The combined number (V2 §7.6) always carries
// its math: read out in full to screen readers, and on screen in a tooltip.
// Where the badge stands on its own (a course's "Teaching in" list) it's a
// button, which on a phone opens the math in a sheet: a tooltip never opens
// to a finger. Inside a row that's a link or a button it stays plain, with
// no control nested in another; that row's tap leads to the page whose
// badge opens (docs/COHESION.md, "Rating badges").

/** "★ 4.2 (61)", with "4.2 from 61 reviews: …" on hover, or a tap with `about`. */
export function CombinedRatingBadge({
  combined,
  about,
}: {
  combined: CombinedRating;
  /**
   * Whose rating it is ("Keiko Ashdown"), where the badge isn't inside
   * another control: it's a button then, and this heads its sheet.
   */
  about?: string;
}) {
  const words = combinedRatingWords(combined);
  const phone = useIsMobile();
  const [open, setOpen] = useState(false);
  if (combined.rating === null)
    return <span className="text-faint">No reviews yet</span>;
  const face = (
    <>
      <StarMark />
      <span className="sr-only">{words}</span>
      <span aria-hidden="true">
        <span className="text-fg">{formatStars(combined.rating)}</span> (
        {combined.reviewCount.toLocaleString("en-US")})
      </span>
    </>
  );
  if (about === undefined)
    return (
      <WithTooltip label={words}>
        <span className="tnum inline-flex items-center gap-1 text-muted">
          {face}
        </span>
      </WithTooltip>
    );
  return (
    <>
      <WithTooltip label={words}>
        <button
          type="button"
          aria-haspopup={phone ? "dialog" : undefined}
          onClick={() => {
            if (phone) setOpen(true);
          }}
          className={cn(
            "hit tnum inline-flex items-center gap-1 text-muted transition-colors hover:text-fg",
            RADIUS.control,
          )}
        >
          {face}
        </button>
      </WithTooltip>
      {phone ? (
        <Sheet open={open} onOpenChange={setOpen}>
          <div className="flex flex-col gap-2 px-4 pt-1 pb-6">
            <SheetTitle className="emph-title text-sm">
              {about}'s rating
            </SheetTitle>
            <p className="emph-secondary text-xs">{words}</p>
          </div>
        </Sheet>
      ) : null}
    </>
  );
}

/**
 * The number, its stars filled to it, and how many reviews it's from, level
 * with the name: the page's one figure, set large in ink, with no panel
 * behind it. Where the reviews come from is on each review, and the math
 * is in the tooltip, which a tap opens too (owner, 2026-09-29: no notice or
 * source here).
 */
export function RatingSummary({
  combined,
  beside = true,
}: {
  combined: CombinedRating;
  /** Level with the page's title beside it; false where it's under a name. */
  beside?: boolean;
}) {
  const words = combinedRatingWords(combined);
  const count = combined.reviewCount;
  return (
    // Beside the header from `lg`: down by the meta line over the title and
    // its 4px, so the number's line is the title's line, at the title's
    // size (20/28 semibold), on its baseline.
    <div
      className={cn(
        "flex flex-wrap items-start gap-x-3 gap-y-2",
        beside && "lg:mt-4 lg:pt-1",
      )}
    >
      {combined.rating === null ? (
        <p className="emph-secondary text-sm">No reviews yet.</p>
      ) : (
        <>
          {/* A button, so a finger's tap and the keyboard reach its math
              as a pointer's hover does: nothing is readable only on hover. */}
          <WithTooltip label={words} tap>
            <button
              type="button"
              aria-label={words}
              className={cn(
                "hit tnum font-semibold text-fg text-xl",
                RADIUS.control,
              )}
            >
              {formatStars(combined.rating)}
            </button>
          </WithTooltip>
          <div className="flex min-w-0 flex-col gap-1">
            <Stars rating={combined.rating} size={14} />
            <span className="tnum text-muted text-sm" data-testid="rating-math">
              from {count.toLocaleString("en-US")} review
              {count === 1 ? "" : "s"}
            </span>
          </div>
        </>
      )}
    </div>
  );
}

/** Five stars, filled to the rating: the kit's, for one review or the big number. */
export { Stars } from "~/ui/stars";
