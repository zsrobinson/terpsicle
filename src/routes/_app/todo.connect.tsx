import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { tabTitle } from "~/core/seo/tab-title";
import { ConnectPage } from "~/features/todo";
import { initAnalytics } from "~/lib/analytics";

// Connect ELMS, see the connection, disconnect, add a calendar file
// (docs/V3.md §3.2, §3.7).
export const Route = createFileRoute("/_app/todo/connect")({
  ssr: false,
  head: () => ({
    meta: [
      { title: tabTitle("ELMS link", "Todo") },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ConnectRoute,
});

function ConnectRoute() {
  useEffect(() => {
    void initAnalytics();
  }, []);
  return <ConnectPage />;
}
