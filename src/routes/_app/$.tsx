import { createFileRoute, notFound } from "@tanstack/react-router";
import { notFoundHead } from "~/core/seo";
import { loadMissingPage } from "~/features/site/missing-page-data";
import { NotFoundPage } from "~/features/site/not-found-page";
import { routeHead } from "~/lib/route-head";

// Every address no other route has (docs/PRODUCT-MODEL.md §3, the missing
// page): a real 404, rendered on the server with what the address most
// likely meant. A splat route rather than only the root's
// `notFoundComponent`, because the match needs a loader, and a loader's
// data is in the first paint (the root's fallback still answers a 404
// thrown under another route). Its loader and page are chunks of their own,
// loaded only for a dead address.
export const Route = createFileRoute("/_app/$")({
  // From another page, the old page stays while the match is worked out:
  // never a loading state of its own.
  staticData: { pending: "reading", column: "text" },
  pendingMs: Number.POSITIVE_INFINITY,
  codeSplitGroupings: [["loader"], ["notFoundComponent"]],
  loader: async ({ location, serverContext }) => {
    throw notFound({
      data: await loadMissingPage(location.pathname, serverContext),
    });
  },
  head: () => routeHead(notFoundHead("Page")),
  notFoundComponent: ({ data }) => <NotFoundPage data={data} />,
});
