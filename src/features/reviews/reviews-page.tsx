import type { ReviewsPageSearch } from "~/core/schema";
import { CoursePage } from "./course-page";
import { InstructorPage } from "./instructor-page";
import type { ReviewsPageData } from "./page-data";
import { TaughtOnlyPage } from "./taught-only-page";

/** `/reviews/$slug`, and the demo's: a course's page or an instructor's. */
export function ReviewsPage({
  page,
  search: { write, sort, rating, term },
}: {
  page: ReviewsPageData;
  search: ReviewsPageSearch;
}) {
  if (page.kind === "course")
    return (
      <CoursePage
        key={page.course.code}
        data={page.course}
        reviews={page.reviews}
        write={write ?? null}
        sort={sort}
        rating={rating}
        term={term}
      />
    );
  if (page.kind === "taught")
    return (
      <TaughtOnlyPage
        key={page.taught.slug}
        data={page.taught}
        write={write !== undefined}
      />
    );
  return (
    <InstructorPage
      key={page.instructor.id}
      data={page.instructor}
      reviews={page.reviews}
      write={write !== undefined}
      sort={sort}
      rating={rating}
      term={term}
    />
  );
}
