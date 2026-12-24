import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { tabTitle } from "~/core/seo/tab-title";
import { HomePage } from "~/features/home/home-page";
import { initAnalytics } from "~/lib/analytics";
import { TERMS_PRELOAD } from "~/lib/terms-preload";

// Home (docs/V3.md §1.5): the installed app's start page (the manifest's
// `start_url`) and where the bar's wordmark goes: what matters now and
// next, from every product. Crawlers are told to skip it. It reads this
// device's plans and the account's data, so it renders only in the browser.
export const Route = createFileRoute("/_app/home")({
  ssr: false,
  head: () => ({
    meta: [{ title: tabTitle("Home") }, { name: "robots", content: "noindex" }],
    links: TERMS_PRELOAD,
  }),
  // Nothing waits for it: the page draws what's on this device meanwhile.
  loader: ({ context }) => {
    import("~/features/home/queries").then(
      ({ startHomeReads }) => startHomeReads(context.queryClient),
      () => {},
    );
  },
  component: HomeRoute,
});

function HomeRoute() {
  // Counted like the products' pages; autocapture stays off here
  // (~/core/analytics): Todo's titles and your courses show.
  useEffect(() => {
    void initAnalytics();
  }, []);
  return <HomePage />;
}
