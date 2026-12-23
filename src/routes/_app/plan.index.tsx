import { createFileRoute } from "@tanstack/react-router";
import { planTitle } from "~/core/seo/tab-title";
import { ProgressView } from "~/features/four-year/progress-panel";

// Plan's Progress tool, its first (docs/PRODUCT-MODEL.md §3): credits by
// kind and every GenEd, in the sidebar at `/plan`.
export const Route = createFileRoute("/_app/plan/")({
  staticData: { planView: "progress" },
  head: () => ({ meta: [{ title: planTitle({}) }] }),
  component: ProgressView,
});
