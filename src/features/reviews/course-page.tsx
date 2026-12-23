import { Link, useNavigate } from "@tanstack/react-router";
import { cn } from "cn";
import {
  IntegrationLabel,
  VIEW_LINK,
} from "~/components/brand/integration-label";
import { termLabel } from "~/core/catalog/terms";
import {
  type CourseInstructorRow,
  type CoursePageData,
  combineRatings,
  instructorSlug,
} from "~/core/reviews";
import {
  type CourseCode,
  type InstructorId,
  instructorNameKey,
  type PageReviews,
  type ReviewBand,
  type ReviewSort,
  type TermId,
} from "~/core/schema";
import { crossLinkClicked } from "~/lib/cross-link";
import { PAGE_EYEBROW, PageHeader } from "~/ui/page-header";
import { SplitLayout } from "~/ui/split-layout";
import { WithTooltip } from "~/ui/tooltip";
import type { ReviewSubject } from "./composer";
import { ReviewsFrame } from "./frame";
import { GradesSection } from "./grades-section";
import { InstructorCompare, rowSlug } from "./instructor-compare";
import { NoReviews } from "./no-reviews";
import { RatingAndWrite } from "./rating";
import { ReviewFilter, ReviewsSection } from "./reviews-section";
import { useDemo, useReviewsRoutes } from "./site";
import { useWriting, useYourTake, WriteReview } from "./write-review";

// /reviews/<course> (V2 §1.1). You open it to pick who to take it with, or
// to find out what you're in for (owner, 2026-12-23: Reviews as "the new
// canonical thing"), so the wide column is who teaches it, side by side
// (./instructor-compare), then what students say, about every instructor,
// never filtered to one (as on PlanetTerp). The narrow one is the course's
// own rating, the way to add yours, then its grades. On a phone: the
// rating, the instructors, the reviews, the grades. No back link (owner).
// The route's loader read it all, so the server's HTML has it.

/** The route's page: what the loader read (page-data.ts). */
export function CoursePage({
  data,
  reviews,
  write,
  sort = "latest",
  rating,
  term: gradesTerm = null,
}: {
  data: CoursePageData;
  reviews: PageReviews;
  /** `?write=<name>`: open the form for who taught you. */
  write: string | null;
  /** `?sort=`: the reviews' order. */
  sort?: ReviewSort;
  /** `?rating=`: only the ones in this band. */
  rating?: ReviewBand;
  /** `?term=`: the grades of one term. */
  term?: TermId | null;
}) {
  const { code, title, term, instructors: rows } = data;
  const demo = useDemo();
  const routes = useReviewsRoutes();
  const navigate = useNavigate();
  const { took, reviewed, ready } = useYourTake({ course: code });
  const writing = useWriting(
    courseSubject(data, took?.instructor ?? write, took?.termId ?? null),
    write !== null,
    ready,
  );
  const nameOf = new Map(rows.map((r) => [r.id, r.name]));

  // Every review of the course: PlanetTerp's of it, and ours.
  const combined = combineRatings([
    {
      source: "planetterp",
      rating: reviews.planetTerpCourse?.rating ?? null,
      reviewCount: reviews.planetTerpCourse?.reviewCount ?? 0,
    },
    {
      source: "terpsicle",
      rating: data.terpsicle?.rating ?? null,
      reviewCount: data.terpsicle?.reviewCount ?? 0,
    },
  ]);

  return (
    <ReviewsFrame page="course" wide>
      <SplitLayout
        size="reading"
        top={
          <PageHeader
            size="reading"
            title={
              // The code is the line over the name, and stays in the
              // heading, since it's what the page is.
              <span className="block">
                {title ? (
                  <>
                    <span className={cn(PAGE_EYEBROW, "ident mb-1")}>
                      {code}
                    </span>{" "}
                    {/* The space keeps the heading's words apart for a
                        screen reader and a copy ("CMSC351 Algorithms"). */}
                    {title}
                  </>
                ) : (
                  <span className="ident">{code}</span>
                )}
              </span>
            }
            status={
              term ? (
                <>
                  Offered in {term.name} ·{" "}
                  <WithTooltip label={`${code}'s sections in ${term.name}`}>
                    <Link
                      to="/schedule/course/$code"
                      params={{ code }}
                      onClick={() => crossLinkClicked("reviews", "schedule")}
                      // In a line of words: its 44px is the hit area's.
                      className={cn(VIEW_LINK, "hit max-md:min-h-0")}
                    >
                      <IntegrationLabel product="schedule" />
                    </Link>
                  </WithTooltip>
                </>
              ) : (
                "Not offered this term"
              )
            }
          />
        }
        sideProps={{ "aria-label": `More about ${code}` }}
        side={
          <RatingAndWrite combined={combined}>
            {rows.length > 0 ? (
              <WriteReview
                took={took}
                reviewed={reviewed}
                ready={ready}
                onWrite={writing.open}
              />
            ) : null}
          </RatingAndWrite>
        }
        // Under the rating on a wide screen; after the reviews on a phone.
        after={
          <GradesSection
            record={data.grades}
            byTerm={data.gradesByTerm}
            term={gradesTerm}
            gradesThrough={data.gradesThrough}
            caption={`Grades in ${code}`}
            none={`PlanetTerp has no grades for ${code} yet.`}
          />
        }
        main={
          <>
            <InstructorCompare
              code={code}
              term={term?.name ?? null}
              rows={rows}
            />
            <ReviewsSection
              instructorId={null}
              course={code}
              reviews={reviews}
              count={demo ? null : combined.reviewCount}
              sort={sort}
              rating={rating}
              filter={
                rows.length > 1 ? (
                  <ReviewFilter
                    label="Instructor"
                    all="All instructors"
                    value={null}
                    options={rows
                      .map((r) => ({ value: rowSlug(r), label: r.name }))
                      .sort((a, b) => a.label.localeCompare(b.label))}
                    onPick={(slug) => {
                      // One instructor in this course is their page's view
                      // of it, read the same way (owner, 2026-09-30).
                      if (slug === null) return;
                      void navigate({
                        to: routes.page,
                        params: { slug },
                        search: {
                          course: code,
                          ...(sort !== "latest" ? { sort } : {}),
                          ...(rating ? { rating } : {}),
                        },
                      });
                    }}
                  />
                ) : undefined
              }
              onEdit={writing.open}
              about={(id) => (
                <AboutInstructor
                  id={id}
                  code={code}
                  name={nameOf.get(id) ?? null}
                />
              )}
              nobody={<NoReviews about={code} />}
            />
          </>
        }
      />
      {writing.popup}
    </ReviewsFrame>
  );
}

/** The form on a course's page: it asks who taught you. */
function courseSubject(
  { code, instructors }: CoursePageData,
  /** Who your plans, or the address, say taught you. */
  who: string | null,
  termId: TermId | null,
): ReviewSubject {
  const key = who ? instructorNameKey(who) : null;
  const known = instructors.find((r) => instructorNameKey(r.name) === key);
  return {
    // By name: you're looking for one you know.
    instructors: [...instructors]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((r: CourseInstructorRow) => ({
        id: r.id,
        name: r.name,
        note: r.lastTermId ? termLabel(r.lastTermId) : undefined,
      })),
    courses: [code],
    instructor: known?.name ?? null,
    course: code,
    termId,
  };
}

/** "Clyde Kruskal": a review's name line, linking to their page for this course. */
function AboutInstructor({
  id,
  code,
  name,
}: {
  id: InstructorId;
  code: CourseCode;
  name: string | null;
}) {
  const routes = useReviewsRoutes();
  return (
    <Link
      to={routes.page}
      params={{ slug: instructorSlug(id) }}
      search={{ course: code }}
      className="hit hover:underline"
    >
      {name ?? "An instructor"}
    </Link>
  );
}
