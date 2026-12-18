import type { ReactNode } from "react";
import { type PlanetTerpReview, planetTerpUrl } from "~/core/schema";
import { formatFullDate } from "~/core/time/format";
import { ListRow } from "~/ui/list-row";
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
// it's from planetterp"). The same row as one of ours, whose meta line ends
// "from PlanetTerp": plain words, the site's name a link to the
// instructor's page there. No author: PlanetTerp publishes none. Plain
// text, never HTML.

/** "from PlanetTerp": where a review came from, and the way to it. */
export function FromPlanetTerp({ slug }: { slug: string }) {
  return (
    <span>
      from{" "}
      <WithTooltip label="Written on PlanetTerp, a separate UMD review site. Shown here with thanks.">
        <a
          href={planetTerpUrl(slug)}
          target="_blank"
          rel="noreferrer"
          className="hit underline decoration-hairline-strong underline-offset-2 transition-colors hover:text-fg hover:decoration-fg"
        >
          PlanetTerp
        </a>
      </WithTooltip>
    </span>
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
          <Stars rating={review.rating} size={12} />
          {review.expectedGrade ? (
            <span>{expectedWords(review.expectedGrade)}</span>
          ) : null}
          <time dateTime={review.createdDate} className="tnum">
            {formatFullDate(review.createdDate)}
          </time>
          <FromPlanetTerp slug={review.instructorId} />
        </div>
        <p className={REVIEW_BODY} data-private>
          {review.body}
        </p>
      </article>
    </ListRow>
  );
}
