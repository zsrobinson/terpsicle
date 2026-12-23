import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { tabTitle } from "~/core/seo/tab-title";
import { settingsSection } from "~/features/settings/sections";
import { YourDataPage } from "~/features/your-data/your-data-page";
import { initAnalytics } from "~/lib/analytics";

// Your data (docs/DATA.md §5.6): download it, add a file back, delete the
// account. Its own page, beside /settings rather than inside it (the `_`
// keeps it out of the settings route's layout), like /settings/notifications.
export const Route = createFileRoute("/_app/settings_/your-data")({
  staticData: { column: "text" },
  ssr: false,
  head: () => ({
    meta: [
      { title: tabTitle(settingsSection("your-data").title, "Settings") },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SectionRoute,
});

function SectionRoute() {
  useEffect(() => {
    void initAnalytics();
  }, []);
  return <YourDataPage />;
}
