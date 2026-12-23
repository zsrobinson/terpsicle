import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { ReviewsPageSearchSchema } from "~/core/schema";
import {
  courseTitle,
  instructorTitle,
  notFoundHead,
  reviewsDemoHead,
} from "~/core/seo";
import { demoReader } from "~/features/reviews/demo/api";
import { ReviewsNotFound } from "~/features/reviews/not-found";
import {
  courseSuggestions,
  instructorSuggestions,
  loadReviewsPage,
} from "~/features/reviews/page-data";
import { ReviewsPage } from "~/features/reviews/reviews-page";
import { routeHead } from "~/lib/route-head";

// A course's or an instructor's page in the demo: `/reviews/$slug`'s own,
// over the demo's data, and every way out of it stays in the demo.
export const Route = createFileRoute("/_app/reviews/demo/$slug")({
  validateSearch: ReviewsPageSearchSchema,
  loaderDeps: ({ search: { course, sort, rating } }) => ({
    course,
    sort,
    rating,
  }),
  staticData: { pending: "reading", column: "wide" },
  pendingMs: Number.POSITIVE_INFINITY,
  codeSplitGroupings: [["loader"], ["component"], ["notFoundComponent"]],
  loader: async ({ params, deps }) => {
    const page = await loadReviewsPage(params.slug, deps, demoReader);
    if (page.kind === "moved")
      throw redirect({
        to: "/reviews/demo/$slug",
        params: { slug: page.slug },
        search: (s) => s,
      });
    if (page.kind === "missing")
      throw notFound({
        data: {
          what: page.what,
          suggestions:
            page.what === "course"
              ? await courseSuggestions(params.slug, demoReader)
              : await instructorSuggestions(params.slug, demoReader),
        },
      });
    return page;
  },
  head: ({ loaderData }) =>
    routeHead(
      loaderData?.kind === "course"
        ? reviewsDemoHead(courseTitle(loaderData.course))
        : loaderData?.kind === "instructor"
          ? reviewsDemoHead(instructorTitle(loaderData.instructor))
          : loaderData?.kind === "taught"
            ? reviewsDemoHead(loaderData.taught.name)
            : notFoundHead("Page"),
    ),
  component: ReviewsDemoSlugRoute,
  notFoundComponent: ({ data }) => <ReviewsNotFound data={data} />,
});

function ReviewsDemoSlugRoute() {
  return (
    <ReviewsPage page={Route.useLoaderData()} search={Route.useSearch()} />
  );
}
