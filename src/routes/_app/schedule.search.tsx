import { createFileRoute } from "@tanstack/react-router";
// Not the barrel: the route tree carries this schema to every page.
import { SearchTabSearchSchema } from "~/core/schema/schedule-url";
import { scheduleTitle } from "~/core/seo/tab-title";
import { SearchPanel } from "~/features/search/search-panel";

// The Search tab (SPEC §3.5): `?q=` is its text (typing replaces the entry)
// and the filter chips are places (each pushes one). Its panel shows in the
// sidebar (src/features/schedule/sidebar.tsx), in its own chunk.
export const Route = createFileRoute("/_app/schedule/search")({
  validateSearch: SearchTabSearchSchema,
  head: () => ({ meta: [{ title: scheduleTitle({ tool: "Search" }) }] }),
  component: SearchPanel,
});
