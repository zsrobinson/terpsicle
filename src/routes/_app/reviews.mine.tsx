import { createFileRoute } from "@tanstack/react-router";
import { pageHead, tabTitle } from "~/core/seo";
import { MyReviewsPage } from "~/features/reviews/mine-page";
import { routeHead } from "~/lib/route-head";

// Your reviews and where each stands (V2.md §1.1). Signed in only; nothing
// here is worth rendering on the server, and search engines leave it out.
export const Route = createFileRoute("/_app/reviews/mine")({
  staticData: { column: "text" },
  ssr: false,
  head: () =>
    routeHead(
      pageHead({
        title: tabTitle("Your reviews", "Reviews"),
        description: "Your reviews on Terpsicle, and where each stands.",
        path: "/reviews/mine",
        noindex: true,
      }),
    ),
  component: MyReviewsPage,
});
