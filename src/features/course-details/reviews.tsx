import { ArrowRight, PenLine } from "lucide-react";
import { Fragment, type ReactNode } from "react";
import { IntegrationLabel } from "~/components/brand/integration-label";
import { MetaSep } from "~/components/panel";
import { formatGpa, formatRating, gradeSummary } from "~/core/grades";
import { type CombinedRating, combineRatings } from "~/core/reviews";
import { instructorPagePath } from "~/core/reviews/slugs";
import {
  type Course,
  type CourseCode,
  type Instructor,
  type PlanetTerpDept,
  planetTerpUrl,
} from "~/core/schema";
import { useAccount } from "~/features/auth/account-store";
import { crossLinkClicked } from "~/lib/cross-link";
import { OutsideLink } from "~/ui/outside-link";
import { StarMark } from "~/ui/stars";
import { WithTooltip } from "~/ui/tooltip";
import { instructorFor } from "./planetterp";

// Instructors, where the choice is made (UX review §3.4): under each name,
// their rating, their GPA here, and their reviews, which open a preview of
// what students say (./reviews-preview.tsx).

/** This instructor's grades in this course, when PlanetTerp has them. */
function courseGrades(
  planetTerp: PlanetTerpDept | null,
  course: Course,
  pt: Instructor | null,
) {
  if (!pt) return null;
  const record = planetTerp?.courses[course.code]?.byInstructor[pt.slug];
  return record ? gradeSummary(record.counts) : null;
}

/**
 * The instructor's rating, PlanetTerp's alone (V2 §7.6): the header and the
 * preview say the same number, credited to PlanetTerp, and never mix in
 * ours, which only our Reviews pages show (docs/decisions.md, "Reviews link
 * out to PlanetTerp"; QA found 4.5 (97) here against 4.6 (88) there).
 */
export function instructorRating(
  name: string,
  planetTerp: PlanetTerpDept | null,
): CombinedRating | null {
  if (!name) return null;
  const pt = instructorFor(planetTerp, name);
  return combineRatings([
    {
      source: "planetterp",
      rating: pt?.rating ?? null,
      reviewCount: pt?.reviewCount ?? 0,
    },
  ]);
}

/**
 * "★ 4.6 · 88 reviews · GPA 3.26", under an instructor's name: the reviews
 * are the way into them (`reviews`, given their words).
 */
export function InstructorMeta({
  name,
  course,
  planetTerp,
  reviews,
}: {
  /** A Testudo name. */
  name: string;
  course: Course;
  planetTerp: PlanetTerpDept | null;
  reviews: (words: string) => ReactNode;
}) {
  const pt = instructorFor(planetTerp, name);
  const combined = instructorRating(name, planetTerp);
  const rating = combined
    ? formatRating(combined.rating, combined.reviewCount).rating
    : null;
  const count = pt?.reviewCount ?? 0;
  const gpa = courseGrades(planetTerp, course, pt)?.averageGpa ?? null;
  const parts = [
    rating ? (
      <span key="rating" className="inline-flex items-center gap-1">
        <StarMark />
        <span className="sr-only">rated {rating} of 5</span>
        <span aria-hidden="true" className="font-medium text-fg">
          {rating}
        </span>
      </span>
    ) : null,
    // Without the department's file (it's loading again, or it failed) the
    // preview says which, rather than this claiming there are none.
    !planetTerp || count > 0 ? (
      <span key="reviews">
        {reviews(
          planetTerp
            ? `${count} ${count === 1 ? "review" : "reviews"}`
            : "Reviews",
        )}
      </span>
    ) : null,
    gpa !== null ? <span key="gpa">GPA {formatGpa(gpa)}</span> : null,
  ].filter((part) => part !== null);
  return (
    <span
      data-instructor-meta=""
      className="tnum inline-flex items-center gap-x-1 whitespace-nowrap"
    >
      {parts.length === 0
        ? "No reviews on PlanetTerp"
        : parts.map((part, i) => (
            <Fragment key={part.key}>
              {i > 0 ? <MetaSep /> : null}
              {part}
            </Fragment>
          ))}
    </span>
  );
}

/** Whether an instructor has anything for their reviews to open. */
export function hasReviews(
  planetTerp: PlanetTerpDept | null,
  name: string,
): boolean {
  const pt = name ? instructorFor(planetTerp, name) : null;
  return pt !== null && pt.reviewCount > 0;
}

/**
 * Where full reviews live, on a line of its own so it can't read as the
 * source note's: Terpsicle Reviews while our pages are open here
 * (V2 §7.1), as a View link; otherwise PlanetTerp, as ways out (all their
 * reviews, and the professor's page, one button from PlanetTerp's form,
 * which has no address of its own). A plain link, like the product menu's:
 * none of Reviews' code loads with the scheduler.
 */
export function ReadThem({
  slug,
  course,
  name,
  reviewCount,
}: {
  slug: string;
  course: CourseCode;
  name: string;
  /** PlanetTerp's count of their reviews. */
  reviewCount: number;
}) {
  const ours = useAccount(
    (s) => s.flags.reviewsPages && s.flags.reviews !== "off",
  );
  // 24px tall from md (WCAG 2.5.8): the two ways out wrap onto two lines
  // in the preview, and at their text's height they nearly touched.
  const link =
    "inline-flex min-h-11 items-center gap-1 font-medium text-fg underline underline-offset-2 hover:no-underline md:min-h-6";
  if (ours)
    return (
      <p>
        <WithTooltip
          label={`All of ${name}'s reviews and grades in ${course}, in Reviews`}
        >
          <a
            href={`${instructorPagePath(slug)}?course=${course}`}
            onClick={() => crossLinkClicked("schedule", "reviews")}
            className={link}
          >
            <IntegrationLabel product="reviews" />
            <ArrowRight size={12} aria-hidden="true" />
          </a>
        </WithTooltip>
      </p>
    );
  return (
    <p className="flex flex-wrap gap-x-4">
      {reviewCount > 0 ? (
        <WithTooltip label={`${name}'s reviews on PlanetTerp, in a new tab`}>
          <OutsideLink href={planetTerpUrl(slug)} className={link}>
            {reviewCount === 1
              ? "Read it on PlanetTerp"
              : `Read all ${reviewCount.toLocaleString("en-US")} on PlanetTerp`}
          </OutsideLink>
        </WithTooltip>
      ) : null}
      <WithTooltip
        label={`Review ${name} on PlanetTerp: their page has "Review this professor"`}
      >
        <OutsideLink href={planetTerpUrl(slug)} className={link}>
          <PenLine size={12} aria-hidden="true" />
          Review on PlanetTerp
        </OutsideLink>
      </WithTooltip>
    </p>
  );
}
