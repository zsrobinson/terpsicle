import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { termLabel } from "~/core/catalog/terms";
import {
  combineRatings,
  courseSlug,
  type TaughtOnlyPageData,
} from "~/core/reviews";
import { instructorNameKey, type TermId } from "~/core/schema";
import { ListRow, ROW_COVER, RowList } from "~/ui/list-row";
import { PageHeader } from "~/ui/page-header";
import { PageSection } from "~/ui/page-section";
import { SplitLayout } from "~/ui/split-layout";
import { ReviewsFrame } from "./frame";
import { NoReviews } from "./no-reviews";
import { RatingAndWrite } from "./rating";
import { ReviewsSection, useMine } from "./reviews-section";
import { useReviewsRoutes } from "./site";
import { TaughtCourses } from "./taught-courses";
import { useWriting, useYourTake, WriteReview } from "./write-review";

// /reviews/<name>?course=<code>: an instructor PlanetTerp doesn't know
// (owner, 2026-09-30: every instructor row on a course page is clickable).
// Our own page, from the instructor history alone: no ratings, grades or
// reviews yet, only what they taught, term by term, and the way to be the
// first to review them (the server mints their id on the first review,
// V2 §7.2). Laid out like an instructor's page, so the two read as one.

/** Nobody's reviewed them, so there's nothing to read or put in order. */
const NOTHING = { terpsicle: [], planetTerp: [], next: null };

export function TaughtOnlyPage({
  data,
  write,
}: {
  data: TaughtOnlyPageData;
  /** `?write`: open the form. */
  write: boolean;
}) {
  const { name, taught } = data;
  const mine = useMine();
  const courses = [...new Set(taught.map((t) => t.course))];
  const { took, ready } = useYourTake({
    course: null,
    instructor: { id: null, name },
    taught: new Set(courses),
  });
  const nameKey = instructorNameKey(name);
  // Yours has the id the server minted, which this page doesn't know.
  const reviewed =
    mine.find(
      (r) =>
        r.status !== "rejected" &&
        courses.includes(r.course) &&
        instructorNameKey(r.reviewedName) === nameKey,
    ) ?? null;
  const writing = useWriting(
    {
      // No id yet: the server mints one from the name and department.
      instructors: [{ id: null, name: took?.instructor ?? name }],
      courses,
      instructor: took?.instructor ?? name,
      // The course you took with them, else the one the page came from.
      course: took?.course ?? data.course,
      termId: took?.termId ?? null,
    },
    write,
    ready,
  );
  return (
    <ReviewsFrame page="instructor" wide>
      <SplitLayout
        size="reading"
        top={
          <PageHeader
            size="reading"
            eyebrow="Instructor"
            title={name}
            status={<TaughtCourses courses={courses} />}
          />
        }
        sideProps={{ "aria-label": `More about ${name}` }}
        side={
          <RatingAndWrite combined={combineRatings([])}>
            <WriteReview
              took={took}
              reviewed={reviewed}
              ready={ready}
              who={name}
              onWrite={writing.open}
            />
          </RatingAndWrite>
        }
        after={<WhatTheyTaught data={data} />}
        main={
          <ReviewsSection
            instructorId={reviewed?.instructorId ?? null}
            course={null}
            reviews={NOTHING}
            count={null}
            sort="latest"
            nobody={
              <NoReviews about={name}>
                PlanetTerp doesn't list them, so there are no ratings or grades
                of theirs to show.
              </NoReviews>
            }
            onEdit={writing.open}
          />
        }
      />
      {writing.popup}
    </ReviewsFrame>
  );
}

/** Every course and term of theirs on record, newest term first. */
function WhatTheyTaught({ data }: { data: TaughtOnlyPageData }) {
  const routes = useReviewsRoutes();
  const terms = new Map<TermId, TaughtOnlyPageData["taught"]>();
  for (const row of data.taught)
    terms.set(row.termId, [...(terms.get(row.termId) ?? []), row]);
  return (
    <PageSection size="reading" title="What they taught">
      <div className="flex flex-col gap-4">
        {[...terms].map(([termId, rows]) => (
          <div key={termId} className="flex flex-col gap-1">
            {/* A group's heading, as over the instructors on a course's page. */}
            <h3 className="emph-heading text-sm">{termLabel(termId)}</h3>
            <RowList
              as="ul"
              aria-label={`Taught in ${termLabel(termId)}`}
              edge="column"
            >
              {rows.map((row) => (
                <ListRow
                  key={row.course}
                  as="li"
                  className="hover:bg-hover"
                  secondary={row.title ?? undefined}
                >
                  <Link
                    to={routes.page}
                    params={{ slug: courseSlug(row.course) }}
                    className={cn(
                      ROW_COVER,
                      "ident block truncate font-medium",
                    )}
                  >
                    {row.course}
                  </Link>
                </ListRow>
              ))}
            </RowList>
          </div>
        ))}
      </div>
    </PageSection>
  );
}
