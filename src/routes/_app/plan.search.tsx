import { createFileRoute } from "@tanstack/react-router";
import { planTitle } from "~/core/seo/tab-title";
import { SearchView } from "~/features/four-year/search-panel";

// Plan's Search view (V3 §2.13), in the sidebar: `?q=` is its text, and
// `?gened=` or `?wildcard=` narrow it (~/core/schema/plan-url).
export const Route = createFileRoute("/_app/plan/search")({
  staticData: { planView: "search" },
  head: () => ({ meta: [{ title: planTitle({ tool: "Search" }) }] }),
  component: SearchView,
});
