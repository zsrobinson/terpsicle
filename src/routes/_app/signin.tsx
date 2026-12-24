import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { SignInErrorSchema } from "~/core/schema";
import { tabTitle } from "~/core/seo/tab-title";
import { SignInPage } from "~/features/auth/signin-page";

// Where sign-in errors land (V2.md §1.1), and test mode's sign-in. Rendered on
// the server as it is while the account answers, so what went wrong and the way
// back are there before the page's code.
export const Route = createFileRoute("/_app/signin")({
  validateSearch: z.object({
    error: SignInErrorSchema.optional().catch(undefined),
    return: z.string().max(512).optional().catch(undefined),
  }),
  head: () => ({
    meta: [
      { title: tabTitle("Sign in") },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SignInRoute,
});

function SignInRoute() {
  const search = Route.useSearch();
  return <SignInPage error={search.error} returnTo={search.return} />;
}
