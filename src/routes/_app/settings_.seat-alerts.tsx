import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { tabTitle } from "~/core/seo/tab-title";
import { SeatAlertsPage } from "~/features/alerts/seat-alerts-page";
import { settingsSection } from "~/features/settings/sections";
import { initAnalytics } from "~/lib/analytics";

// Seat alerts (V2.md §6.5): every section you're watching for a seat, with
// Stop. Its own page, beside /settings rather than inside it (the `_` keeps
// it out of the settings route's layout), like /settings/notifications.
export const Route = createFileRoute("/_app/settings_/seat-alerts")({
  staticData: { column: "text" },
  ssr: false,
  head: () => ({
    meta: [
      { title: tabTitle(settingsSection("seat-alerts").title, "Settings") },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SectionRoute,
});

function SectionRoute() {
  useEffect(() => {
    void initAnalytics();
  }, []);
  return <SeatAlertsPage />;
}
