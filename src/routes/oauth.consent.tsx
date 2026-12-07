import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { ConsentPage } from "~/features/agents/consent-page";

// Where an app connecting to the signed-in MCP server asks to act for
// someone (docs/MCP.md, "Signed-in server"). The Worker sends people here
// from /oauth/authorize; nothing links to it.
export const Route = createFileRoute("/oauth/consent")({
  ssr: false,
  validateSearch: z.object({
    h: z.string().max(200).optional().catch(undefined),
    error: z
      .enum(["invalid", "unverified", "expired"])
      .optional()
      .catch(undefined),
  }),
  head: () => ({
    meta: [
      { title: "Connect an app · Terpsicle" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ConsentRoute,
});

function ConsentRoute() {
  const search = Route.useSearch();
  return <ConsentPage handle={search.h} error={search.error} />;
}
