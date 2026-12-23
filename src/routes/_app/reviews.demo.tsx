import { createFileRoute } from "@tanstack/react-router";
import { ReviewsDemoSearchSchema } from "~/core/schema";
import { pageHead } from "~/core/seo";
import { ReviewsDemoPage } from "~/features/reviews/demo/demo-page";
import { routeHead } from "~/lib/route-head";

// What Reviews could look like here (docs/decisions.md, "A demo of Reviews
// at /reviews/demo"): one course, real numbers, sample reviews. It's up
// whether or not our own Reviews pages are.
export const Route = createFileRoute("/_app/reviews/demo")({
  staticData: { column: "wide" },
  validateSearch: ReviewsDemoSearchSchema,
  head: () =>
    routeHead(
      pageHead({
        title: "A demo of Reviews · Terpsicle",
        description:
          "What course and instructor reviews could look like in Terpsicle.",
        path: "/reviews/demo",
        noindex: true,
      }),
    ),
  component: ReviewsDemoRoute,
});

function ReviewsDemoRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <ReviewsDemoPage
      search={search}
      onSearch={(change, { push = false } = {}) =>
        void navigate({
          search: (s) => ({ ...s, ...change }),
          replace: !push,
          resetScroll: false,
        })
      }
    />
  );
}
