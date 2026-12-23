import { createFileRoute } from "@tanstack/react-router";
import { planTitle } from "~/core/seo/tab-title";
import { ProblemsView } from "~/features/four-year/problems-panel";

// Plan's Problems view (V3 §2.8), in the sidebar, in its own chunk.
export const Route = createFileRoute("/_app/plan/problems")({
  staticData: { planView: "problems" },
  head: () => ({ meta: [{ title: planTitle({ tool: "Problems" }) }] }),
  component: ProblemsView,
});
