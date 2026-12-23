import { createFileRoute } from "@tanstack/react-router";
import { scheduleTitle } from "~/core/seo/tab-title";
import { RegisterPanel } from "~/features/register/register-panel";

// The Register tab (SPEC §3.10): the registration checklist, with the .ics
// builder. Its panel shows in the sidebar (src/features/schedule/sidebar.tsx), in its own
// chunk, loaded on first use or on intent (hovering its rail tab).
export const Route = createFileRoute("/_app/schedule/register")({
  head: () => ({ meta: [{ title: scheduleTitle({ tool: "Register" }) }] }),
  component: RegisterPanel,
});
