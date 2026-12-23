import { createFileRoute } from "@tanstack/react-router";
import { ReviewsHomeSearchSchema } from "~/core/schema";
import { reviewsHomeHead } from "~/core/seo";
import { useAccount } from "~/features/auth/account-store";
import { ReviewsHomePage } from "~/features/reviews/home-page";
import { loadReviewsHome, readerFor } from "~/features/reviews/page-data";
import { ReviewsThinPage } from "~/features/reviews/thin-page";
import { routeHead } from "~/lib/route-head";

// Terpsicle Reviews (V2.md §1.1): find a course, or one of your classes.
// `?q=` is the search's text, so a department's link is a search; every
// view canonicalizes to /reviews.
export const Route = createFileRoute("/_app/reviews/")({
  staticData: { column: "wide" },
  validateSearch: ReviewsHomeSearchSchema,
  loaderDeps: ({ search }) => ({ q: search.q }),
  // The loader's data code is its own chunk, like the page: nothing of
  // Reviews loads with other pages (scripts/check-bundle.ts).
  // Typing in the search changes `?q=` and runs the loader again: the page,
  // and the text being typed, stay put while it does, never a loading state.
  pendingMs: Number.POSITIVE_INFINITY,
  codeSplitGroupings: [["loader"], ["component"], ["notFoundComponent"]],
  loader: async ({ deps, serverContext }) =>
    loadReviewsHome(deps.q, await readerFor(serverContext)),
  head: () => routeHead(reviewsHomeHead()),
  component: ReviewsHomeRoute,
});

function ReviewsHomeRoute() {
  const data = Route.useLoaderData();
  const { q } = Route.useSearch();
  // While our pages are off, the tab's page is the thin one in the frame
  // (docs/decisions.md, "Reviews is a thin page in the frame").
  const pages = useAccount((s) => s.flags.reviewsPages);
  if (!pages) return <ReviewsThinPage data={data} />;
  return <ReviewsHomePage data={data} q={q ?? ""} />;
}
