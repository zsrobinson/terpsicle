import { createFileRoute } from "@tanstack/react-router";
import { reviewsDemoHead, tabTitle } from "~/core/seo";
import { ReviewsPolicyPage } from "~/features/reviews/policy-page";
import { routeHead } from "~/lib/route-head";

// What reviews can say, from inside the demo.
export const Route = createFileRoute("/_app/reviews/demo/policy")({
  staticData: { column: "text" },
  head: () => routeHead(reviewsDemoHead(tabTitle("What's allowed", "Reviews"))),
  component: ReviewsPolicyPage,
});
