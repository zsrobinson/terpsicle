import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { ReviewsPageSearchSchema } from "~/core/schema";
import {
  courseHead,
  instructorHead,
  notFoundHead,
  taughtOnlyHead,
} from "~/core/seo";
import { ReviewsNotFound } from "~/features/reviews/not-found";
import {
  courseSuggestions,
  instructorSuggestions,
  loadReviewsPage,
  readerFor,
} from "~/features/reviews/page-data";
import { ReviewsPage } from "~/features/reviews/reviews-page";
import { routeHead } from "~/lib/route-head";

// An instructor's or a course's page (V2.md §1.1): /reviews/kruskal,
// /reviews/cmsc351. One level under /reviews, so a search result reads
// like a name (owner, 2026-09-28); a course code is four letters and three
// digits, which nobody's name is (src/core/reviews/slugs.ts). Rendered on
// the server, reviews and all, and cached at the edge. `?course=CMSC351`
// narrows an instructor's page (and canonicalizes to the whole page); an
// unknown address is a real 404, with "Did you mean…".
export const Route = createFileRoute("/_app/reviews/$slug")({
  validateSearch: ReviewsPageSearchSchema,
  // `?term=` picks between grades the page has: nothing to load.
  loaderDeps: ({ search: { course, sort, rating } }) => ({
    course,
    sort,
    rating,
  }),
  // The loader's data code is its own chunk, like the page: nothing of
  // Reviews loads with other pages (scripts/check-bundle.ts).
  // Picking a course changes `?course=` and runs the loader again: the page
  // stays put while it does, never a loading state. From another page, a
  // slow one loads under the bar as a reading page.
  staticData: { pending: "reading", column: "wide" },
  pendingMs: Number.POSITIVE_INFINITY,
  codeSplitGroupings: [["loader"], ["component"], ["notFoundComponent"]],
  loader: async ({ params, deps, serverContext }) => {
    const reader = await readerFor(serverContext);
    const page = await loadReviewsPage(params.slug, deps, reader);
    // One address per page: /reviews/CMSC351 and /reviews/goldman_aaron move.
    if (page.kind === "moved")
      throw redirect({
        to: "/reviews/$slug",
        params: { slug: page.slug },
        search: (s) => s,
        statusCode: 301,
      });
    if (page.kind === "missing")
      throw notFound({
        data: {
          what: page.what,
          suggestions:
            page.what === "course"
              ? await courseSuggestions(params.slug, reader)
              : await instructorSuggestions(params.slug, reader),
        },
      });
    return page;
  },
  head: ({ loaderData }) =>
    routeHead(
      loaderData?.kind === "course"
        ? courseHead(loaderData.course)
        : loaderData?.kind === "instructor"
          ? instructorHead(loaderData.instructor)
          : loaderData?.kind === "taught"
            ? taughtOnlyHead(loaderData.taught)
            : notFoundHead("Page"),
    ),
  component: ReviewsSlugRoute,
  notFoundComponent: ({ data }) => <ReviewsNotFound data={data} />,
});

function ReviewsSlugRoute() {
  return (
    <ReviewsPage page={Route.useLoaderData()} search={Route.useSearch()} />
  );
}
