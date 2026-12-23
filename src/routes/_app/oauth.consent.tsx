import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { ConsentErrorSchema, ConsentHandleSchema } from "~/core/schema/agents";
import { tabTitle } from "~/core/seo/tab-title";
import { ConsentPage } from "~/features/agents/consent-page";

// Where an app connecting to the MCP server's account tools asks to act for
// someone (docs/MCP.md, "Signing in"). The Worker sends people here
// from /oauth/authorize; nothing links to it.
export const Route = createFileRoute("/_app/oauth/consent")({
  ssr: false,
  validateSearch: z.object({
    h: ConsentHandleSchema.optional().catch(undefined),
    error: ConsentErrorSchema.optional().catch(undefined),
  }),
  head: () => ({
    meta: [
      { title: tabTitle("Connect an app") },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ConsentRoute,
});

function ConsentRoute() {
  const search = Route.useSearch();
  return <ConsentPage handle={search.h} error={search.error} />;
}
