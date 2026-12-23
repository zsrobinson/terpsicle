import { createFileRoute } from "@tanstack/react-router";
import { planTitle } from "~/core/seo/tab-title";
import { OverviewView } from "~/features/four-year/overview-panel";

// Plan's Overview, its first tool: the plan's credits and GPA, the GenEds
// left and its problems, in the sidebar at `/plan`.
export const Route = createFileRoute("/_app/plan/")({
  staticData: { planView: "overview" },
  head: () => ({ meta: [{ title: planTitle({}) }] }),
  component: OverviewView,
});
