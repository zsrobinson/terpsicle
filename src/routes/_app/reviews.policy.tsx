import { createFileRoute } from "@tanstack/react-router";
import { pageHead, tabTitle } from "~/core/seo";
import { ReviewsPolicyPage } from "~/features/reviews/policy-page";
import { routeHead } from "~/lib/route-head";

// What reviews can say, and how checks and removals work (V2.md §7.5).
export const Route = createFileRoute("/_app/reviews/policy")({
  staticData: { column: "text" },
  head: () =>
    routeHead(
      pageHead({
        title: tabTitle("What's allowed", "Reviews"),
        description:
          "What Terpsicle reviews can and can't say, how each is checked before it's posted, and how removals work.",
        path: "/reviews/policy",
      }),
    ),
  component: ReviewsPolicyPage,
});
