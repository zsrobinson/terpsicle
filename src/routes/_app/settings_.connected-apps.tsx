import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { tabTitle } from "~/core/seo/tab-title";
import { ConnectedAppsPage } from "~/features/agents/connected-apps-page";
import { settingsSection } from "~/features/settings/sections";
import { initAnalytics } from "~/lib/analytics";

// Connected apps (docs/MCP.md, "Signing in"): the apps that may act for
// you, with Disconnect. Its own page, beside /settings rather than inside it
// (the `_` keeps it out of the settings route's layout), like
// /settings/notifications.
export const Route = createFileRoute("/_app/settings_/connected-apps")({
  staticData: { column: "text" },
  ssr: false,
  head: () => ({
    meta: [
      { title: tabTitle(settingsSection("connected-apps").title, "Settings") },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SectionRoute,
});

function SectionRoute() {
  useEffect(() => {
    void initAnalytics();
  }, []);
  return <ConnectedAppsPage />;
}
