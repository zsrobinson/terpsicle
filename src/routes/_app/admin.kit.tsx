import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { KitViewSchema } from "~/core/schema/admin-kit";
import { tabTitle } from "~/core/seo/tab-title";
import { AdminFrame } from "~/features/admin/admin-frame";
import { KitPage } from "~/features/admin/kit-page";

// The page kit, every piece in every state, for reviewing it side by side in
// both themes (docs/COHESION.md §3, Phase 2). Admins only, like the rest of
// /admin (src/server/auth/pages.ts). `?view=` picks a part of the kit, and is
// the kit's own ViewSwitch working on a real URL.
export const Route = createFileRoute("/_app/admin/kit")({
  ssr: false,
  validateSearch: z.object({
    view: KitViewSchema.optional().catch(undefined),
  }),
  head: () => ({
    meta: [
      { title: tabTitle("Kit", "Admin") },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminKitRoute,
});

function AdminKitRoute() {
  const { view } = Route.useSearch();
  return (
    <AdminFrame>
      <KitPage view={view ?? "all"} />
    </AdminFrame>
  );
}
