import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
  DecisionStageSchema,
  ModerationKindSchema,
  StoredVerdictSchema,
} from "~/core/schema";
import { tabTitle } from "~/core/seo/tab-title";
import { AdminFrame } from "~/features/admin/admin-frame";
import { DecisionsPage } from "~/features/admin/decisions-page";

// The decision log (V2 §10). Filters live in the URL, so Back undoes one.
export const Route = createFileRoute("/_app/admin/decisions")({
  ssr: false,
  validateSearch: z.object({
    surface: ModerationKindSchema.optional().catch(undefined),
    stage: DecisionStageSchema.optional().catch(undefined),
    verdict: StoredVerdictSchema.optional().catch(undefined),
  }),
  head: () => ({
    meta: [
      { title: tabTitle("Decisions", "Admin") },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminDecisionsRoute,
});

function AdminDecisionsRoute() {
  const filters = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <AdminFrame>
      <DecisionsPage
        filters={filters}
        onFilters={(next) => void navigate({ search: next })}
      />
    </AdminFrame>
  );
}
