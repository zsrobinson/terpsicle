import { cn } from "cn";
import type { ReactNode } from "react";
import { type PlanetTerpReview, planetTerpUrl } from "~/core/schema";
import { formatMonthYear } from "~/core/time/format";
import { OutsideLink } from "~/ui/outside-link";
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";
import { expectedWords, ReviewRow } from "./review-card";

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
    <ReviewRow
      id={review.id}
      source="planetterp"
      about={about}
      course={showCourse ? review.course : null}
      rating={review.rating}
      facts={[
        review.expectedGrade ? expectedWords(review.expectedGrade) : null,
        <PlanetTerpChip key="from" slug={review.instructorId} />,
      ]}
      when={
        <time dateTime={review.createdMonth}>
          {formatMonthYear(review.createdMonth)}
        </time>
      }
      body={review.body}
    />
  );
}
