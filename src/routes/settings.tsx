import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { redirectOldSettingsLink } from "~/features/settings/sections";
import { SettingsPage } from "~/features/settings/settings-page";
import { initAnalytics } from "~/lib/analytics";

// Settings (docs/decisions.md, "Settings is a list of sections"): the list
// of its sections, each its own page beside this one (/settings/account,
// …). A link to a part of the old one long page (`/settings#watching`, in
// older seat-alert emails) goes on to that part's page, replacing this one
// in history.
export const Route = createFileRoute("/settings")({
  ssr: false,
  beforeLoad: ({ location }) => redirectOldSettingsLink(location.hash),
  head: () => ({
    meta: [
      { title: "Settings · Terpsicle" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SettingsRoute,
});

function SettingsRoute() {
  // Counted like the products' pages; autocapture stays off here
  // (~/core/analytics).
  useEffect(() => {
    void initAnalytics();
  }, []);
  return <SettingsPage />;
}
