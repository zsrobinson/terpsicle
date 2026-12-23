import { createFileRoute, Outlet } from "@tanstack/react-router";
import { tabTitle } from "~/core/seo";
import { ReviewsDemoProvider } from "~/features/reviews/demo/provider";

// Reviews as it would be with everything here (docs/decisions.md, "A demo of
// Reviews at /reviews/demo"): the real pages, walkable, over recorded
// numbers and sample reviews. It's up whether or not our own pages are, and
// search engines leave all of it out.
export const Route = createFileRoute("/_app/reviews/demo")({
  // Each page inside names itself; what holds for all of them is here.
  head: () => ({
    meta: [
      { title: tabTitle("Reviews (demo)") },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ReviewsDemoRoute,
});

function ReviewsDemoRoute() {
  return (
    <ReviewsDemoProvider>
      <Outlet />
    </ReviewsDemoProvider>
  );
}
