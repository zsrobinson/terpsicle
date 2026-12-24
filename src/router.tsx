import {
  createRouter,
  type LocationRewrite,
  stringifySearchWith,
} from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import {
  NOT_FOUND_PATH,
  type PageRequestContext,
  scrollKeyOf,
} from "~/core/routing";
import { CSP_NONCE_HEADER } from "~/core/schema";
import {
  preloadRouteStates,
  routeStates,
} from "~/features/site/lazy-route-states";
import { bootSignedOut } from "~/lib/boot-hints";
import { frontDoorAt } from "~/lib/first-frame";
import { keepPressAcrossTakeover } from "~/lib/keep-press";
import { rememberPlaces } from "~/lib/last-places";
import { createQueryClient } from "~/lib/query-client";
import { notePlaceOnLeaving, restoresScroll } from "~/lib/scroll-restoration";
import { noteServedPage } from "~/lib/served-page";
import {
  defaultViewTransition,
  settleViewTransitions,
} from "~/lib/view-transition";
import { writesAtOnce } from "~/lib/writes-at-once";
import { routeTree } from "./routeTree.gen";

/**
 * The CSP nonce the Worker made for this response
 * (src/server/security/headers.ts). The server render puts it on
 * TanStack's own inline scripts, which carry per-request data and so can't
 * be hashed; the browser reads it back from the page's `csp-nonce` meta.
 */
const cspNonce = createIsomorphicFn()
  .server(() => getRequestHeader(CSP_NONCE_HEADER))
  .client((): string | undefined => undefined);

/** The 404 at an address the Worker refused, which the address bar keeps. */
export function refusedAt(address: string): LocationRewrite {
  const swap = (from: string, to: string) => (opts: { url: URL }) => {
    if (opts.url.pathname === from) opts.url.pathname = to;
    return opts.url;
  };
  return {
    input: swap(address, NOT_FOUND_PATH),
    output: swap(NOT_FOUND_PATH, address),
  };
}

// TanStack Start calls this on the server and in the browser.
export function getRouter() {
  const nonce = cspNonce();
  // One per server render (never shared between requests) and one per page.
  const queryClient = createQueryClient();
  const { RoutePending, RouteError } = routeStates();
  notePlaceOnLeaving();
  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: restoresScroll(
      (pathname): boolean =>
        pathname === openedAt &&
        (router.state.matches.every((match) => match.ssr !== false) ||
          (frontDoorAt(pathname) !== null && bootSignedOut())),
    ),
    // A product's tab returns to its last place, scroll and all: the entry
    // it opens carries that place's key (~/core/routing's `scrollKeyOf`).
    getScrollRestorationKey: scrollKeyOf,
    defaultPreload: "intent",
    // One loading and one failure state for every route (docs/COHESION.md).
    defaultPendingComponent: RoutePending,
    defaultErrorComponent: RouteError,
    // The Worker renders the pending state for browser-only routes, and the
    // default 500ms minimum would hold it there after the page is ready.
    defaultPendingMinMs: 0,
    // Text as text: `?q=351`, not the default's `?q=%22351%22`
    // (it quotes any string that would parse as JSON). Parsing still reads
    // `351` as a number, so every search schema takes numbers back as
    // text (`~/core/schema/schedule-url`).
    stringifySearch: stringifySearchWith(JSON.stringify),
    // Push, pop, tab or none for each navigation, drawn by
    // src/styles/transitions.css (~/lib/view-transition).
    defaultViewTransition: defaultViewTransition(),
    // A page someone may not load is the 404, rendered at its own path while
    // the address stays what they asked for (src/server/worker.ts). Matched
    // by its address, the browser would hydrate the 404's HTML as the admin
    // page: React throws the page away and it blinks. So the server says
    // which it was, and the browser matches that address as the 404 too.
    // Only then: a rewrite costs every other page's links a URL parse.
    // And which page it drew: offline, that can be another address's
    // (~/lib/served-page). A page kept before this said so has none.
    dehydrate: (): { refused: boolean; served?: string } => ({
      refused: router.latestLocation.pathname === NOT_FOUND_PATH,
      served: router.latestLocation.pathname,
    }),
    hydrate: ({ refused, served }) => {
      if (frontDoorAt(window.location.pathname)) keepPressAcrossTakeover();
      if (!refused && served !== undefined)
        noteServedPage(served, window.location.pathname);
      // The head's preload links did their work before this ran. Left in the
      // manifest, all 240 or so are React elements too: hydrated, then
      // rendered and compared again at each new page title. The server's
      // tags stay where they are.
      for (const route of Object.values(router.ssr?.manifest?.routes ?? {}))
        delete route.preloads;
      if (refused)
        router.update({
          ...router.options,
          rewrite: refusedAt(window.location.pathname),
        });
    },
    ...(nonce ? { ssr: { nonce } } : {}),
  });
  // The page the browser opened on (a server's router has no address yet).
  const openedAt = router.isServer ? null : router.latestLocation.pathname;
  // Streams what a server render's queries fetched into the page, hydrates
  // it in the browser, and wraps the app in QueryClientProvider.
  setupRouterSsrQueryIntegration({ router, queryClient });
  // Each transition's new page, once the router has rendered it.
  settleViewTransitions(router);
  if (!router.isServer) {
    writesAtOnce(router.history);
    // The loading and failure states load on their own (they carry the
    // family bar). A page the Worker drew as loading (`ssr: false`) needs
    // them to hydrate, so anywhere but `/` the head preloads their files
    // (src/routes/__root.tsx) and this takes them up now; on `/`, the
    // marketing page, which has its own frame, as soon as anything
    // navigates. The service worker keeps them for offline.
    if (window.location.pathname !== "/") void preloadRouteStates();
    router.subscribe("onBeforeNavigate", () => void preloadRouteStates());
    // Each product's last place, for its tab (~/lib/last-places).
    rememberPlaces(router);
  }
  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
    // What the Worker passes each server render (src/server.ts): loaders
    // read it as `serverContext`, which is undefined in the browser.
    server: { requestContext: PageRequestContext };
  }
}
