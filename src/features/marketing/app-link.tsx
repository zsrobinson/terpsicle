import { Link, useRouter } from "@tanstack/react-router";
import { type ComponentProps, useCallback, useEffect, useState } from "react";
import { savesData } from "~/lib/saves-data";

// The page's links into the app (docs/decisions.md, "The sample grows into
// the app"). With the product's code here, the router opens it at once and
// the sample grows into it. Without it, the link is the browser's own: the
// server draws the product's loading screen in a round trip, while the router
// would leave this page standing until the code came, seconds on a slow
// phone. So the code comes early: when someone reaches for the link, and
// before that, whenever the page is idle, for the hero's link and for the
// step the page is on. The service worker keeps every product's code from a
// first visit anyway (scripts/pwa-precache.ts), so it's fetched once.

/**
 * The products whose code has come. The page's, not one link's: a link is
 * made anew when its tooltip's code arrives (components/lazy-tooltip.tsx).
 * Only the browser adds to it, so the server's HTML has none.
 */
const arrived = new Set<string>();

/**
 * A file didn't come (offline, or a deploy removed it). The router can't tell:
 * the head script takes the failure (~/lib/load-recovery), so the import ends
 * on nothing, which its lazy route counts as loaded and never asks for again.
 * From then on a product that isn't here yet is opened by a page load.
 */
let lost = false;
let listening = false;
function listenForLosses(): void {
  if (listening) return;
  listening = true;
  window.addEventListener("vite:preloadError", () => {
    lost = true;
  });
}

interface AppLinkProps extends Omit<ComponentProps<"a">, "href"> {
  to: string;
  /** Load the product's code once the page is idle, not only on intent. */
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
  const [here, setHere] = useState(() => arrived.has(to));
  const load = useCallback(() => {
    if (lost && !arrived.has(to)) return;
    listenForLosses();
    void router.preloadRoute({ to }).then((matches) => {
      if (lost && !arrived.has(to)) return;
      if (!matches?.every((match) => match.status === "success")) return;
      arrived.add(to);
      setHere(true);
    });
  }, [router, to]);

  useEffect(() => {
    if (!early || savesData()) return;
    return onceIdle(load);
  }, [early, load]);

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
        load();
        onPointerEnter?.(event);
      }}
      onFocus={(event) => {
        load();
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
