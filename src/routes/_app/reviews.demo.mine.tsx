import { createFileRoute } from "@tanstack/react-router";
import { reviewsDemoHead, tabTitle } from "~/core/seo";
import { MyReviewsPage } from "~/features/reviews/mine-page";
import { routeHead } from "~/lib/route-head";

// Your reviews in the demo: two samples, and whatever you write in it.
export const Route = createFileRoute("/_app/reviews/demo/mine")({
  staticData: { column: "text" },
  ssr: false,
  head: () => routeHead(reviewsDemoHead(tabTitle("Your reviews", "Reviews"))),
  component: MyReviewsPage,
});
