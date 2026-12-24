import { createFileRoute, useRouter } from "@tanstack/react-router";
import { type JSX, useCallback, useEffect, useState } from "react";
import { productAt } from "~/core/routing/product";
import { TERMS_KEY } from "~/core/schema/keys";
// Not the barrel: the route tree carries this schema to every page.
import { ScheduleSearchSchema } from "~/core/schema/schedule-url";
import { scheduleHead } from "~/core/seo/products";
import { App } from "~/features/schedule/app";
import { initAnalytics, track } from "~/lib/analytics";
import { clientConfig } from "~/lib/config";
import { SCHEDULE_FIRST_FRAME_END } from "~/lib/first-frame";
import { routeHead } from "~/lib/route-head";

// The scheduler (`SCHEDULE_PATH` in ~/core/routing). Each rail tab and each
// drill-in is a child route (schedule.<tab>.tsx, schedule.course.$code.tsx,
// …) whose component the sidebar shows; this layout carries the params every
// view keeps: the term, the open plan, `?plan=` for a shared plan (DATA.md
// §8) and `?demo=1`. Old-style `/schedule?tab=&course=` links redirect in
// schedule.index.tsx. src/features/schedule/README.md, "URL state".
/**
 * The browser paints nothing of the page until its loading frame is all parsed
 * (`blocking="render"` on an expected element): the server streams it, and a
 * slow phone would paint the bar with no day under it for a frame or two
 * (e2e/phone-first-load.spec.ts). Where the browser doesn't know `expect`, it's
 * ignored.
 */
const FIRST_FRAME_LINK = {
  rel: "expect",
  href: `#${SCHEDULE_FIRST_FRAME_END}`,
  blocking: "render",
} as JSX.IntrinsicElements["link"];

/** The first published file the loader reads, fetched with the page's code. */
const TERMS_PRELOAD: JSX.IntrinsicElements["link"][] =
  clientConfig.dataSource === "live"
    ? [
        {
          rel: "preload",
          href: `${clientConfig.dataBaseUrl}/${TERMS_KEY}`,
          as: "fetch",
          crossOrigin: "anonymous",
        },
      ]
    : [];

/** This document opened on the scheduler, and its loader hasn't run yet. */
let openedHere =
  typeof window !== "undefined" &&
  productAt(window.location.pathname) === "schedule";

export const Route = createFileRoute("/_app/schedule")({
  // Everything lives in the browser (IndexedDB, web worker); the Worker only
  // serves the shell (BUILD.md §4).
  ssr: false,
  // Still rendered on the server, as the first `ssr: false` route's head is:
  // what crawlers and link previews read. The children's only name the tab
  // (they don't reach the server), so this one decides for them: one
  // canonical page, and noindex wherever the URL carries someone's plan.
  head: ({ match, matches }) => {
    const head = routeHead(
      scheduleHead({
        route: matches.at(-1)?.fullPath,
        shared: match.search.plan !== undefined,
      }),
    );
    return {
      ...head,
      links: [...head.links, FIRST_FRAME_LINK, ...TERMS_PRELOAD],
    };
  },
  // While it loads, the scheduler's own bar, not the family bar's other shape.
  staticData: { pending: "schedule", opensAtOnce: true },
  validateSearch: ScheduleSearchSchema,
  // The browser's first page reads its saved plans and the term list before it
  // draws (~/features/schedule/ahead). Coming from another product, the page
  // reads its own: the move shouldn't wait, and what a hover read could be out
  // of date by the click.
  loader: async ({ context, abortController }) => {
    if (!openedHere) return;
    openedHere = false;
    const { readAhead } = await import("~/features/schedule/ahead");
    await readAhead(context.queryClient, abortController.signal);
  },
  staleTime: Number.POSITIVE_INFINITY,
  // Left before it draws, the load is forgotten, and cancelling it drops what
  // it read. A cached copy would keep that for the next visit.
  gcTime: 0,
  component: SchedulePage,
});

function SchedulePage() {
  // Only the shared plan redraws the page: every other param is a tool's or
  // the stores' (README.md, "Speed").
  const plan = Route.useSearch({ select: (search) => search.plan });
  const router = useRouter();
  // Plan's "View schedule" (docs/V3.md §2.12), as the page was opened: the
  // term in the URL can change before the handoff runs.
  const [handoff] = useState(() => {
    // The router's own copy is the URL's raw words (a term id is a number):
    // only `useSearch` hands back what the schema made of them.
    const { from, term } = ScheduleSearchSchema.parse(
      router.state.location.search,
    );
    return from === "plan" ? { termId: term } : null;
  });
  const dropFrom = useCallback(() => {
    void router.navigate({
      to: router.state.location.pathname,
      search: (prev: Record<string, unknown>) => ({ ...prev, from: undefined }),
      replace: true,
      state: (prev: object) => prev,
    } as never);
  }, [router]);
  const clearShared = useCallback(() => {
    void router.navigate({
      to: router.state.location.pathname,
      search: (prev: Record<string, unknown>) => ({ ...prev, plan: undefined }),
      replace: true,
      state: (prev: object) => prev,
    } as never);
  }, [router]);

  useEffect(() => {
    void initAnalytics();
    track("app_loaded", { dataSource: clientConfig.dataSource });
  }, []);

  // The sidebar shows the child routes' views itself, keeping each mounted
  // while hidden (src/features/schedule/sidebar.tsx), so there's no <Outlet />.
  return (
    <App
      sharedParam={plan}
      onClearShared={clearShared}
      handoff={handoff}
      onHandoffDone={dropFrom}
    />
  );
}
