import { createFileRoute } from "@tanstack/react-router";
import { scheduleTitle } from "~/core/seo/tab-title";
import { ProblemsPanel } from "~/features/problems/problems-panel";

// The Problems tab (SPEC §3.6). Its panel shows in the sidebar
// (src/features/schedule/sidebar.tsx), in its own chunk, loaded on first use or on intent
// (hovering its rail tab).
export const Route = createFileRoute("/_app/schedule/problems")({
  head: () => ({ meta: [{ title: scheduleTitle({ tool: "Problems" }) }] }),
  component: ProblemsPanel,
});
