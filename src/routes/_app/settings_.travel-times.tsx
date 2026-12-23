import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { tabTitle } from "~/core/seo/tab-title";
import { settingsSection } from "~/features/settings/sections";
import { TravelTimesPage } from "~/features/travel/travel-times-page";
import { initAnalytics } from "~/lib/analytics";

// Travel times (SPEC §3.7): your pace, Accessible routes and extra time per
// trip, as Schedule's Walk settings have them. Its own page, beside /settings
// rather than inside it (the `_` keeps it out of the settings route's
// layout), like /settings/notifications.
export const Route = createFileRoute("/_app/settings_/travel-times")({
  staticData: { column: "text" },
  ssr: false,
  head: () => ({
    meta: [
      { title: tabTitle(settingsSection("travel-times").title, "Settings") },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SectionRoute,
});

function SectionRoute() {
  useEffect(() => {
    void initAnalytics();
  }, []);
  return <TravelTimesPage />;
}
