import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { tabTitle } from "~/core/seo/tab-title";
import { NotificationsPage } from "~/features/notifications/notifications-page";
import { settingsSection } from "~/features/settings/sections";
import { initAnalytics } from "~/lib/analytics";

// Notifications (V2.md §6.2): every type and channel, this device, and the
// devices with notifications on. Its own page, beside /settings rather than
// inside it (the `_` keeps it out of the settings route's layout).
export const Route = createFileRoute("/_app/settings_/notifications")({
  staticData: { column: "text" },
  ssr: false,
  head: () => ({
    meta: [
      { title: tabTitle(settingsSection("notifications").title, "Settings") },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: NotificationsRoute,
});

function NotificationsRoute() {
  useEffect(() => {
    void initAnalytics();
  }, []);
  return <NotificationsPage />;
}
