import { ROUTE_STATES_PRELOAD } from "virtual:terpsicle/route-states-preload";
import geist from "@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url";
import {
  createRootRouteWithContext,
  HeadContent,
  Outlet,
  Scripts,
  useRouterState,
} from "@tanstack/react-router";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { type ReactNode, useEffect, useState } from "react";
// Not the barrel: its settings page pulls the scheduler's stores into every
// page (scripts/check-bundle.ts keeps them out of `/`).
import { LazyFrame } from "~/components/lazy-frame";
import { SKIP_LINKS_SLOT_ID } from "~/components/workbench/skip-links-slot";
import { productAt } from "~/core/routing/product";
import { hasSessionCookie } from "~/core/routing/routing";
import { AccountBoot } from "~/features/auth/account-boot";
import { KeysLayer } from "~/features/keys/keys-layer";
import { Pwa } from "~/features/pwa/pwa";
import { pwaLinks, pwaMeta, themeColorMeta } from "~/features/pwa/pwa-head";
import { routeStates } from "~/features/site/lazy-route-states";
import { ActivityLogBoot } from "~/lib/activity-log-boot";
import { BOOT_ATTRS } from "~/lib/boot-hints";
import { markBooted } from "~/lib/booted";
import { InlineScript } from "~/lib/inline-script";
import { lazyComponent } from "~/lib/lazy-component";
import { installPressState } from "~/lib/press-state";
import type { RouterContext } from "~/lib/query-client";
import { SheetIndent } from "~/ui/sheet-indent";
import { TooltipProvider } from "~/ui/tooltip-provider";
import appCss from "../styles.css?url";

// Toasts show only after something happens, so sonner loads once the page
// has, in a chunk of its own (scripts/check-bundle.ts), which the service
// worker keeps for offline (scripts/pwa-precache.ts). A toast raised before
// it mounts isn't lost: sonner replays what's still up when its Toaster
// subscribes. If the chunk doesn't arrive, it's asked for again once the
// browser is back online (~/lib/lazy-component): Undo toasts are how this
// app does without confirmation dialogs.
const Toaster = lazyComponent<object>(
  () => import("~/ui/sonner").then((m) => m.Toaster),
  () => null,
  { Loading: null },
);

function Toasts() {
  const [mounted, setMounted] = useState(false);
  // Once the browser is idle, so its code isn't parsed while the page is
  // still getting ready to answer a tap.
  useEffect(() => {
    if (typeof requestIdleCallback !== "function") {
      const timer = setTimeout(() => setMounted(true), 1);
      return () => clearTimeout(timer);
    }
    const idle = requestIdleCallback(() => setMounted(true), { timeout: 2000 });
    return () => cancelIdleCallback(idle);
  }, []);
  if (!mounted) return null;
  return <Toaster />;
}

/** The leaf route is `/` (the root's own types know only itself). */
function isMarketingPage(matches: readonly { routeId: string }[]): boolean {
  return matches.at(-1)?.routeId === "/";
}

export const Route = createRootRouteWithContext<RouterContext>()({
  head: ({ matches }) => ({
    meta: [
      { charSet: "utf-8" },
      // `viewport-fit=cover`: edge to edge on an iPhone, under the notch, the
      // home indicator and Safari's toolbars. The bars pad themselves by the
      // safe areas (`--safe-*` in src/styles.css). `minimum-scale=1`: a
      // phone never zooms out to fit something a pixel too wide for a frame
      // while a page loads, which moved every fixed bar (the tab bar 3px,
      // the screens gate's hscroll). Pinching in still zooms.
      {
        name: "viewport",
        content:
          "width=device-width, initial-scale=1, minimum-scale=1, viewport-fit=cover",
      },
      { title: "Terpsicle" },
      {
        name: "description",
        content: "A fast, clear class scheduler for UMD students.",
      },
      ...pwaMeta,
      // Link previews (Messages, Slack, Discord). Pages set their own title;
      // these stay the site's name and line.
      { property: "og:site_name", content: "Terpsicle" },
      { property: "og:type", content: "website" },
      { property: "og:title", content: "Terpsicle" },
      {
        property: "og:description",
        content: "A fast, clear class scheduler for UMD students.",
      },
      { name: "twitter:card", content: "summary" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      // The umbrella mark (pnpm tsx scripts/build-icons.ts). The SVG follows
      // the browser's theme; the PNG is for browsers without SVG favicons.
      { rel: "icon", href: "/icons/favicon.svg", type: "image/svg+xml" },
      {
        rel: "icon",
        href: "/icons/favicon-32.png",
        type: "image/png",
        sizes: "32x32",
      },
      {
        rel: "apple-touch-icon",
        href: "/icons/apple-touch-icon.png",
        sizes: "180x180",
      },
      ...pwaLinks,
      // The text face, fetched with the page rather than once the stylesheet
      // asks: a page drawn in the fallback swapped to it after, and "Sign
      // in" and every label beside it moved (e2e/frame-shift.spec.ts). The
      // Latin file only: the rest load if a page needs them.
      {
        rel: "preload",
        href: geist,
        as: "font",
        type: "font/woff2",
        crossOrigin: "anonymous",
      },
      // Every page but `/` may be drawn as loading, or fail, before its code
      // arrives: fetch the router's states alongside the page's own code
      // (~/features/site/lazy-route-states). `/` has its own frame.
      ...(isMarketingPage(matches)
        ? []
        : ROUTE_STATES_PRELOAD.map((href) => ({
            rel: "modulepreload",
            href,
          }))),
    ],
  }),
  shellComponent: RootDocument,
  component: RootLayout,
  // With the family bar, so a chunk of its own in the browser.
  notFoundComponent: routeStates().NotFoundPage,
});

/**
 * "in" where the page's own request carries a session, so its first paint
 * holds the account's place rather than offer "Sign in", whatever this
 * browser has saved (~/lib/boot-hints takes it from there). Presence only:
 * who it is, and whether it still holds, is /api/me's answer. In the
 * browser it's nothing, so React never touches the mark. A page kept at the
 * edge is rendered for no one signed in (src/server/pages/shared-pages.ts).
 */
const sessionMark = createIsomorphicFn()
  .server(() =>
    hasSessionCookie(getRequestHeader("cookie") ?? null) ? "in" : undefined,
  )
  .client((): string | undefined => undefined);

// The HTML shell is server-rendered (theme before first paint, fonts, CSS);
// the scheduler renders only in the browser (`ssr: false`), while `/` and the
// other static pages render on the server too.
function RootDocument({ children }: { children: ReactNode }) {
  // The product's hue (src/styles.css, `data-product`): on <html>, so menus,
  // sheets and toasts portaled to the body take it too.
  const product = useRouterState({
    select: (state) => productAt(state.location.pathname),
  });
  return (
    <html
      lang="en"
      data-product={product ?? undefined}
      {...{ [BOOT_ATTRS.account]: sessionMark() }}
      suppressHydrationWarning
    >
      <head>
        {/* Ahead of the theme script, which points them at a picked theme
            (syncThemeColor, src/lib/theme.ts). */}
        {themeColorMeta.map(({ scheme, content, media }) => (
          <meta
            key={scheme}
            name="theme-color"
            content={content}
            media={media}
            data-scheme={scheme}
          />
        ))}
        {/* Inline, so they run before paint (the theme, the sidebar's width)
            and before the app's scripts load (load recovery, Zod's config,
            Chrome's install prompt). The CSP allows each by hash:
            src/lib/inline-scripts.ts. */}
        <InlineScript name="theme" />
        <InlineScript name="sidebarWidth" />
        <InlineScript name="bootHints" />
        <InlineScript name="loadRecovery" />
        <InlineScript name="zodJitless" />
        <InlineScript name="installPrompt" />
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootLayout() {
  // React has taken over the page: load recovery may now show its note
  // without breaking hydration (~/lib/load-recovery).
  useEffect(markBooted, []);
  // A finger's press shows at once.
  useEffect(installPressState, []);
  // `/` has none of the app's shortcuts to show.
  const marketing = useRouterState({
    select: (state) => isMarketingPage(state.matches),
  });
  return (
    <TooltipProvider>
      {/* A page's skip links come first of all (~/components/workbench/skip-links). */}
      <div id={SKIP_LINKS_SLOT_ID} />
      {/* The tab bar, before the page: the keyboard and a
          screen reader's landmarks reach the products first. */}
      <LazyFrame />
      {/* The page scales back behind a sheet; the frame and toasts stay put
          over it. */}
      <SheetIndent>
        <AccountBoot />
        <ActivityLogBoot />
        <Outlet />
        <Pwa />
      </SheetIndent>
      <Toasts />
      {/* Hold ⌘ to see the keys, `?` for all of them. */}
      {marketing ? null : <KeysLayer />}
    </TooltipProvider>
  );
}
