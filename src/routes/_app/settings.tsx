import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { tabTitle } from "~/core/seo/tab-title";
import { useOldSettingsLink } from "~/features/settings/old-settings-link";
import { SettingsPage } from "~/features/settings/settings-page";
import { initAnalytics } from "~/lib/analytics";

// Settings (docs/decisions.md, "Settings is a list of sections"): the list
// of its sections, each its own page beside this one (/settings/account,
// …). A link to a part of the old one long page (`/settings#watching`, in
// older seat-alert emails) goes on to that part's page, replacing this one
// in history (./old-settings-link).
//
// Rendered on the server as it is while the account answers: a cold load
// shows the list with the page, not once its code is in.
export const Route = createFileRoute("/_app/settings")({
  staticData: { column: "text" },
  head: () => ({
    meta: [
      { title: tabTitle("Settings") },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SettingsRoute,
});

function SettingsRoute() {
  useOldSettingsLink();
  // Counted like the products' pages; autocapture stays off here
  // (~/core/analytics).
  useEffect(() => {
    void initAnalytics();
  }, []);
  return <SettingsPage />;
}
