import { createFileRoute } from "@tanstack/react-router";
import { ReviewsHomeSearchSchema } from "~/core/schema";
import { reviewsDemoHead } from "~/core/seo";
import { demoReader } from "~/features/reviews/demo/api";
import { ReviewsHomePage } from "~/features/reviews/home-page";
import { loadReviewsHome } from "~/features/reviews/page-data";
import { routeHead } from "~/lib/route-head";

// The demo's front page: `/reviews`' own, over the demo's data.
export const Route = createFileRoute("/_app/reviews/demo/")({
  staticData: { column: "wide" },
  validateSearch: ReviewsHomeSearchSchema,
  loaderDeps: ({ search }) => ({ q: search.q }),
  pendingMs: Number.POSITIVE_INFINITY,
  codeSplitGroupings: [["loader"], ["component"], ["notFoundComponent"]],
  loader: ({ deps }) => loadReviewsHome(deps.q, demoReader),
  head: () => routeHead(reviewsDemoHead()),
  component: ReviewsDemoHomeRoute,
});

function ReviewsDemoHomeRoute() {
  const { q } = Route.useSearch();
  return <ReviewsHomePage data={Route.useLoaderData()} q={q ?? ""} />;
}
