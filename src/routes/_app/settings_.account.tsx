import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { tabTitle } from "~/core/seo/tab-title";
import { AccountSettingsPage } from "~/features/auth/settings-account";
import { settingsSection } from "~/features/settings/sections";
import { initAnalytics } from "~/lib/analytics";

// Account (V2.md §1.1): your Google name, the email and directory ID, sign
// out. Its own page, beside /settings rather than inside it (the `_` keeps it
// out of the settings route's layout), like /settings/notifications.
export const Route = createFileRoute("/_app/settings_/account")({
  staticData: { column: "text" },
  ssr: false,
  head: () => ({
    meta: [
      { title: tabTitle(settingsSection("account").title, "Settings") },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SectionRoute,
});

function SectionRoute() {
  useEffect(() => {
    void initAnalytics();
  }, []);
  return <AccountSettingsPage />;
}
