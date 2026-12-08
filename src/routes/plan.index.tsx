import { createFileRoute } from "@tanstack/react-router";
import { ProgressView } from "~/features/four-year/progress-panel";

// Plan's Progress tool, its first (docs/PRODUCT-MODEL.md §3): credits by
// kind and every GenEd, in the sidebar at `/plan`.
export const Route = createFileRoute("/plan/")({
  staticData: { planView: "progress" },
  component: ProgressView,
});
