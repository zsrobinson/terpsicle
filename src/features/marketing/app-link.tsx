import { type AnyRouter, Link, useRouter } from "@tanstack/react-router";
import { type ComponentProps, useCallback, useEffect } from "react";
import { create } from "zustand";
import { savesData } from "~/lib/saves-data";

// The page's links into the app (docs/decisions.md, "The sample grows into the
// app"). With the product's code here, the router opens it at once and the
// sample grows into it. Without it, the link is the browser's own: the router
// would leave this page standing until the code came, seconds on a slow phone.
// So the code comes early, whenever the page is idle, for the hero's link and
// for the step the page is on; and when someone reaches for a link, the router
// loads the page itself, data included. Only then: Reviews reads data as it
// opens, and scrolling past it mustn't fetch any.

/**
 * The products the router can open at once. The page's, not one link's: all
 * its links to a product change together, and a link is made anew when its
 * tooltip's code arrives (components/lazy-tooltip.tsx). Only the browser adds
 * to it, so the server's HTML has none.
 */
const useArrived = create<{ products: ReadonlySet<string> }>(() => ({
  products: new Set(),
}));

/**
 * The products a file didn't come for (offline, or a deploy removed it). The
 * router can't tell: the head script takes the failure (~/lib/load-recovery),
 * so the import ends on nothing, which its lazy route counts as loaded and
 * never asks for again. From then on such a product is opened by a page load.
 * The failure doesn't say whose file it was, so it counts against whatever is
 * on its way at the time.
 */
const lost = new Set<string>();
const onItsWay = new Set<{ readonly to: string }>();
let listening = false;
function listenForLosses(): void {
  if (listening) return;
  listening = true;
  window.addEventListener("vite:preloadError", () => {
    for (const { to } of onItsWay) lost.add(to);
  });
}

/** Loads a product with `load`, which says whether it can now open at once. */
async function bring(
  to: string,
  load: () => Promise<boolean | undefined>,
): Promise<void> {
  if (lost.has(to) || useArrived.getState().products.has(to)) return;
  listenForLosses();
  const trip = { to };
  onItsWay.add(trip);
  try {
    if ((await load()) && !lost.has(to))
      useArrived.setState(({ products }) => ({
        products: new Set(products).add(to),
      }));
  } catch {
    // It didn't come: the link stays the browser's.
  } finally {
    onItsWay.delete(trip);
  }
}

/** A product's code, and nothing its page would read. */
async function loadCode(router: AnyRouter, to: string): Promise<boolean> {
  const [routes] = router.getMatchedRoutes(to);
  await Promise.all(routes.map((route) => router.loadRouteChunk(route)));
  // One that reads data as it opens would still keep a click waiting.
  return routes.every(
    ({ options }) => !options.loader || options.staticData?.opensAtOnce,
  );
}

/** A product as a click would open it: the router's own preload. */
async function loadPage(
  router: AnyRouter,
  to: string,
): Promise<boolean | undefined> {
  const matches = await router.preloadRoute({ to });
  return matches?.every((match) => match.status === "success");
}

declare module "@tanstack/react-router" {
  interface StaticDataRouteOption {
    /** Has a loader, but one that never keeps a move within the app waiting. */
    opensAtOnce?: boolean;
  }
}

interface AppLinkProps extends Omit<ComponentProps<"a">, "href"> {
  to: string;
  /** Load the product's code once the page is idle, before anyone reaches for it. */
  early?: boolean;
}

export function AppLink({
  to,
  early = false,
  onPointerEnter,
  onFocus,
  ...props
}: AppLinkProps) {
  const router = useRouter();
  const here = useArrived((s) => s.products.has(to));
  const reach = useCallback(
    () => void bring(to, () => loadPage(router, to)),
    [router, to],
  );

  useEffect(() => {
    if (!early || savesData()) return;
    return onceIdle(() => void bring(to, () => loadCode(router, to)));
  }, [early, router, to]);

  return (
    <Link
      {...props}
      to={to}
      // A target of its own leaves the click to the browser: `_top` is this
      // window. (`reloadDocument` would say it, but a Link keeps the first
      // value it's given.)
      target={here ? undefined : "_top"}
      data-app-link={here ? "ready" : "loading"}
      onPointerEnter={(event) => {
        reach();
        onPointerEnter?.(event);
      }}
      onFocus={(event) => {
        reach();
        onFocus?.(event);
      }}
    />
  );
}

/** Runs `work` once the page has loaded and gone idle. Returns a cancel. */
function onceIdle(work: () => void): () => void {
  let cancel = () => {};
  const wait = () => {
    if (typeof requestIdleCallback === "function") {
      const id = requestIdleCallback(work);
      cancel = () => cancelIdleCallback(id);
    } else {
      // Safari has no idle callback: a moment after the page's own work.
      const id = window.setTimeout(work, 1000);
      cancel = () => window.clearTimeout(id);
    }
  };
  if (document.readyState === "complete") wait();
  else window.addEventListener("load", wait, { once: true });
  return () => {
    window.removeEventListener("load", wait);
    cancel();
  };
}
