import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { tabTitle } from "~/core/seo/tab-title";
import { useOldSettingsLink } from "~/features/settings/old-settings-link";
import { SettingsPage } from "~/features/settings/settings-page";
import { initAnalytics } from "~/lib/analytics";

// Settings (docs/decisions.md, "Settings is a list of sections"): the list of
// its sections, each its own page beside this one (/settings/account, …). A
// link to `/settings#watching` (in seat-alert emails already sent) goes on to
// that section, replacing this one in history (./old-settings-link).
export const Route = createFileRoute("/settings")({
  staticData: { column: "text" },
  ssr: false,
  head: () => ({
    meta: [
      { title: tabTitle("Settings") },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SettingsRoute,
});

function SettingsRoute() {
  const old = useOldSettingsLink();
  // Counted like the products' pages; autocapture stays off here
  // (~/core/analytics).
  useEffect(() => {
    void initAnalytics();
  }, []);
  return old ? null : <SettingsPage />;
}
