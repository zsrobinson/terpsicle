import { cn } from "cn";
import type { ReactNode } from "react";
import { type PlanetTerpReview, planetTerpUrl } from "~/core/schema";
import { formatFullDate } from "~/core/time/format";
import { ListRow } from "~/ui/list-row";
import { OutsideLink } from "~/ui/outside-link";
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";
import { Stars } from "./rating";
import {
  expectedWords,
  REVIEW_BODY,
  REVIEW_META,
  REVIEW_ROW,
  ReviewNameLine,
} from "./review-card";

// A PlanetTerp review among ours (owner, 2026-09-28: "let's actually
// display reviews from planetterp … an info icon or chip mentioning that
// it's from planetterp"; docs/decisions.md, "PlanetTerp reviews are shown,
// marked as theirs"). The same row as one of ours, whose meta line wears a
// "PlanetTerp" chip: a way out to the instructor's page there, so it ends
// with the arrow and opens a new tab (CONTEXT.md, "Way out"). No author:
// PlanetTerp publishes none. Plain text, never HTML.

/** "PlanetTerp ↗": where a review came from, and the way to it. */
export function PlanetTerpChip({ slug }: { slug: string }) {
  return (
    <WithTooltip label="Written on PlanetTerp, a separate UMD review site. Shown here with thanks.">
      <OutsideLink
        href={planetTerpUrl(slug)}
        className={cn(
          // A tag's size and corner (RULES §3, §4), outlined: it's a link.
          "hit h-5 gap-1 border border-hairline-strong px-1.5 font-medium text-muted text-xs transition-colors hover:border-fg hover:text-fg",
          RADIUS.tag,
        )}
      >
        PlanetTerp
      </OutsideLink>
    </WithTooltip>
  );
}

export function PlanetTerpReviewCard({
  review,
  showCourse,
  about,
}: {
  review: PlanetTerpReview;
  showCourse: boolean;
  /** Who it's about, where a list mixes instructors. */
  about?: ReactNode;
}) {
  return (
    <ListRow as="li" align="start" className={REVIEW_ROW}>
      <article
        className="flex min-w-0 flex-1 flex-col gap-1"
        data-review={review.id}
        data-source="planetterp"
      >
        <ReviewNameLine
          about={about}
          course={showCourse ? review.course : null}
        />
        <div className={REVIEW_META}>
          <Stars rating={review.rating} size={14} />
          {review.expectedGrade ? (
            <span>{expectedWords(review.expectedGrade)}</span>
          ) : null}
          <time dateTime={review.createdDate} className="tnum">
            {formatFullDate(review.createdDate)}
          </time>
          <PlanetTerpChip slug={review.instructorId} />
        </div>
        <p className={REVIEW_BODY} data-private>
          {review.body}
        </p>
      </article>
    </ListRow>
  );
}
