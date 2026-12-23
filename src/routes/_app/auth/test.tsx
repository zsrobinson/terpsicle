import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { tabTitle } from "~/core/seo/tab-title";
import { TestSignInPage } from "~/features/auth/test-sign-in-page";

// Test mode's sign-in (V2.md §4.6): previews, `pnpm dev:mock` and e2e only.
export const Route = createFileRoute("/_app/auth/test")({
  ssr: false,
  validateSearch: z.object({
    return: z.string().max(512).optional().catch(undefined),
  }),
  head: () => ({
    meta: [
      { title: tabTitle("Test sign-in") },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: TestSignInRoute,
});

function TestSignInRoute() {
  const search = Route.useSearch();
  return <TestSignInPage returnTo={search.return} />;
}
