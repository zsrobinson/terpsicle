import { Link, useNavigate } from "@tanstack/react-router";
import { cn } from "cn";
import { addGradeCounts, formatGpa, gradeSummary } from "~/core/grades";
import {
  combineRatings,
  courseSlug,
  type InstructorCourse,
  type InstructorPageData,
  instructorSlug,
  type RatingSource,
  terpsicleRating,
} from "~/core/reviews";
import type {
  CourseCode,
  InstructorId,
  PageReviews,
  ReviewBand,
  ReviewSort,
  TermId,
} from "~/core/schema";
import { Button } from "~/ui/button";
import { ListRow, ROW_COVER, RowList } from "~/ui/list-row";
import { PageHeader } from "~/ui/page-header";
import { PageSection } from "~/ui/page-section";
import { SplitLayout } from "~/ui/split-layout";
import { INLINE_LINK, ReviewsFrame } from "./frame";
import { GradesSection } from "./grades-section";
import { GradeStrip, GradeStripEnds } from "./instructor-compare";
import { NoReviews } from "./no-reviews";
import { RatingAndWrite } from "./rating";
import { ReviewFilter, ReviewsSection, useMine } from "./reviews-section";
import { useShowAll } from "./search-param";
import { useDemo, useReviewsRoutes } from "./site";
import { TaughtCourses } from "./taught-courses";
import { useWriting, useYourTake, WriteReview } from "./write-review";

// /reviews/<instructor> (V2 §1.1), the course page's twin: who they are,
// then what students say, with the narrow column their rating, the way to
// add yours, their grades, and those grades course by course. `?course=` is
// them in one course: its reviews, their grades there held up against
// everyone's, and the way back to all of theirs. On a phone: the name, the
// rating, the reviews, then the grades. No back link: where it went changed
// in ways you wouldn't expect (owner). The route's loader read it all, so
// the server's HTML has it.

/** The route's page: what the loader read. */
export function InstructorPage({
  data,
  reviews,
  write,
  sort = "latest",
  rating,
  term = null,
}: {
  data: InstructorPageData;
  reviews: PageReviews;
  /** `?write`: open the form (from "Review your classes"). */
  write: boolean;
  /** `?sort=`: the reviews' order. */
  sort?: ReviewSort;
  /** `?rating=`: only the ones in this band. */
  rating?: ReviewBand;
  /** `?term=`: the grades of one term, in one course. */
  term?: TermId | null;
}) {
  const { id, course } = data;
  const demo = useDemo() !== null;
  const routes = useReviewsRoutes();
  const navigate = useNavigate();
  const mine = useMine();
  const name =
    data.name ??
    mine.find((r) => r.instructorId === id)?.instructorName ??
    "Instructor";

  // Their courses: PlanetTerp's grade data, and what reviews are about.
  const courses = new Set<CourseCode>(data.courses.map((c) => c.code));
  for (const r of reviews.terpsicle ?? []) courses.add(r.course);
  if (course) courses.add(course);
  const courseList = [...courses].sort();

  // Ours: every course's (the loader's, live), or the published numbers when
  // the page shows some of them. The demo's samples count for nothing: its
  // ratings are real.
  const ours: RatingSource | null = demo
    ? null
    : !course && !rating && reviews.terpsicle
      ? terpsicleRating(reviews.terpsicle)
      : data.terpsicle
        ? { source: "terpsicle", ...data.terpsicle }
        : null;
  const combined = combineRatings([
    {
      source: "planetterp",
      rating: data.planetTerp?.rating ?? null,
      reviewCount: data.planetTerp?.reviewCount ?? 0,
    },
    ...(ours ? [ours] : []),
  ]);

  const { took, reviewed, ready } = useYourTake({
    course,
    instructor: { id, name },
    taught: new Set(data.courses.map((c) => c.code)),
  });
  const writing = useWriting(
    {
      instructors: [{ id, name: took?.instructor ?? name }],
      courses: course ? [course] : courseList,
      instructor: took?.instructor ?? name,
      course: course ?? took?.course ?? null,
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
            eyebrow={data.ta ? "Teaching assistant" : "Instructor"}
            title={name}
            status={
              course ? (
                <span>
                  In{" "}
                  <Link
                    to={routes.page}
                    params={{ slug: courseSlug(course) }}
                    className={cn("ident", INLINE_LINK)}
                  >
                    {course}
                  </Link>{" "}
                  ·{" "}
                  <Link
                    to={routes.page}
                    params={{ slug: instructorSlug(id) }}
                    className={INLINE_LINK}
                  >
                    All their courses
                  </Link>
                </span>
              ) : data.courses.length > 0 ? (
                <TaughtCourses courses={data.courses.map((c) => c.code)} />
              ) : undefined
            }
          />
        }
        sideProps={{ "aria-label": `More about ${name}` }}
        side={
          <RatingAndWrite combined={combined}>
            {data.name && courseList.length > 0 ? (
              <WriteReview
                took={took}
                reviewed={reviewed}
                ready={ready}
                who={name}
                onWrite={writing.open}
              />
            ) : null}
          </RatingAndWrite>
        }
        // Under the rating on a wide screen; after the reviews on a phone.
        after={
          course ? (
            <GradesInCourse
              data={data}
              course={course}
              name={name}
              term={term}
            />
          ) : data.courses.length > 0 ? (
            <AllTheirGrades data={data} name={name} />
          ) : null
        }
        main={
          <ReviewsSection
            instructorId={id}
            course={course}
            reviews={reviews}
            count={
              demo
                ? null
                : course
                  ? (reviews.planetTerpCount ?? 0) +
                    (reviews.terpsicle?.length ?? 0)
                  : combined.reviewCount
            }
            sort={sort}
            rating={rating}
            filter={
              courseList.length > 1 ? (
                <ReviewFilter
                  label="Course"
                  all="All courses"
                  value={course}
                  options={courseList.map((c) => ({
                    value: c,
                    label: c,
                    ident: true,
                  }))}
                  onPick={(picked) =>
                    void navigate({
                      to: routes.page,
                      params: { slug: instructorSlug(id) },
                      search: {
                        ...(picked ? { course: picked } : {}),
                        ...(sort !== "latest" ? { sort } : {}),
                        ...(rating ? { rating } : {}),
                      },
                      resetScroll: false,
                    })
                  }
                />
              ) : undefined
            }
            nobody={
              <NoReviews about={course ? `${name} in ${course}` : name}>
                {/* The course's page said "4.5 (97)" and led here. */}
                {course && combined.reviewCount > 0 ? (
                  <Link
                    to={routes.page}
                    params={{ slug: instructorSlug(id) }}
                    className={INLINE_LINK}
                  >
                    {combined.reviewCount === 1
                      ? "Read their review from another course"
                      : `Read their ${combined.reviewCount.toLocaleString("en-US")} reviews from other courses`}
                  </Link>
                ) : null}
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

/** Their grades in one course, the course's own marked on each column. */
function GradesInCourse({
  data,
  course,
  name,
  term,
}: {
  data: InstructorPageData;
  course: CourseCode;
  name: string;
  term: TermId | null;
}) {
  const record = data.courses.find((c) => c.code === course)?.grades ?? null;
  // The only one who's taught it is the course: nothing to hold them against.
  const everyone = data.courseGrades;
  const alone =
    record !== null &&
    everyone !== null &&
    record.counts.every((n, i) => n === everyone[i]);
  return (
    <GradesSection
      title={
        <>
          Grades in <span className="ident">{course}</span>
        </>
      }
      record={record}
      everyone={alone ? null : everyone}
      everyoneWords={`Everyone in ${course}`}
      byTerm={data.gradesByTerm}
      term={term}
      gradesThrough={data.gradesThrough}
      caption={`${name}'s grades in ${course}`}
      none={`PlanetTerp has no grades for ${name} in ${course}.`}
    />
  );
}

/** Every course of theirs, summed (the shape of how they grade), then each. */
function AllTheirGrades({
  data,
  name,
}: {
  data: InstructorPageData;
  name: string;
}) {
  const { courses } = data;
  const [only] = courses;
  return (
    <>
      <GradesSection
        record={{
          counts: addGradeCounts(courses.map((c) => c.grades.counts)),
          semesters: Math.max(...courses.map((c) => c.grades.semesters)),
        }}
        of={
          courses.length > 1
            ? `in ${courses.length} courses`
            : only
              ? `in ${only.code}`
              : undefined
        }
        gradesThrough={data.gradesThrough}
        caption={`${name}'s grades`}
        none={null}
      />
      {courses.length > 1 ? (
        <CourseGrades id={data.id} courses={courses} />
      ) : null}
    </>
  );
}

/** The strips' column; large text on a phone leaves room for the GPA alone. */
const STRIP = "w-28 @max-[16rem]/section:hidden";

/** Courses listed before "Show more". */
const COURSES_SHOWN = 6;

/** Each course they've taught, most students first: how it's graded there. */
function CourseGrades({
  id,
  courses,
}: {
  id: InstructorId;
  courses: readonly InstructorCourse[];
}) {
  const routes = useReviewsRoutes();
  const { all, showAll, ref } = useShowAll<HTMLDivElement>();
  const shown =
    all || courses.length <= COURSES_SHOWN + 1
      ? courses
      : courses.slice(0, COURSES_SHOWN);
  return (
    <PageSection
      size="reading"
      title="By course"
      aside={
        // Over the columns, as on a course's page.
        <span aria-hidden="true" className="flex gap-4 text-xs">
          <span>GPA</span>
          <GradeStripEnds className={STRIP} />
        </span>
      }
    >
      <RowList ref={ref} as="ul" edge="column">
        {shown.map(({ code, grades }) => {
          const gpa = gradeSummary(grades.counts).averageGpa;
          return (
            <ListRow
              key={code}
              as="li"
              className="hover:bg-hover"
              trail={
                gpa === null ? null : (
                  <span className="flex items-center gap-4">
                    <span>
                      <span className="sr-only">average GPA </span>
                      {formatGpa(gpa)}
                    </span>
                    <span className={STRIP}>
                      <GradeStrip counts={grades.counts} />
                    </span>
                  </span>
                )
              }
            >
              <Link
                to={routes.page}
                params={{ slug: instructorSlug(id) }}
                search={{ course: code }}
                className={cn(ROW_COVER, "ident block truncate font-medium")}
              >
                {code}
              </Link>
            </ListRow>
          );
        })}
      </RowList>
      {shown.length < courses.length ? (
        <Button
          variant="outline"
          className="w-fit"
          onClick={() => showAll(shown.length)}
        >
          Show {courses.length - shown.length} more
        </Button>
      ) : null}
    </PageSection>
  );
}
