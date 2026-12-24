import { lazy, Suspense, useLayoutEffect, useMemo, useState } from "react";
import { tabBarAt } from "~/core/routing/tab-bar";
import { useTabBarPath } from "~/features/site/missing";
import { tabBarServedElsewhere } from "~/lib/served-page";

// The app's frame around a page: the phone's tab bar (./tab-bar), in its own
// chunk, asked for only on a page that has it: `/`, sign-in and admin never
// load it (scripts/check-bundle.ts). The server renders it into the page, and
// the browser keeps that HTML while the chunk arrives, so it doesn't flash in.
//
// That HTML is drawn for the server's page's product. If the page moves to
// another product before the chunk arrives, hydrating it wouldn't match (its
// links say which is current), and React would throw away the whole page's
// HTML. So the frame is drawn afresh for the new page instead. Within a product
// (`/schedule` settling on `/schedule/courses?term=…`) it's the same and
// hydrates as usual.
//
// Before the page in the document, so the keyboard and a screen reader's
// landmarks reach the products first.

/**
 * A chunk that never fails: one that doesn't arrive (offline, or a deploy
 * removed it) is asked for again when the browser comes back online, or after a
 * wait that doubles up to 30s. Until then the server's HTML stays, with links
 * that work as plain links, and that's where it rests where a browser keeps the
 * failed fetch for the page's life (Chromium does). Never a reload to force it,
 * which could lose what's being typed (docs/decisions.md, "A frame whose code
 * didn't arrive stays as served"). A failed `lazy()` would reach the router's
 * failure state and take the page with it.
 *
 * A chunk that didn't arrive rejects, or resolves to nothing where its failure
 * was taken on the way (a canceled `vite:preloadError`).
 */
function untilLoaded<T>(
  load: () => Promise<T | undefined>,
  wait = 1000,
): Promise<T> {
  const again = () =>
    new Promise<T>((resolve) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const retry = () => {
        window.removeEventListener("online", retry);
        clearTimeout(timer);
        resolve(untilLoaded(load, Math.min(wait * 2, 30_000)));
      };
      window.addEventListener("online", retry);
      if (navigator.onLine) timer = setTimeout(retry, wait);
    });
  return load().then((loaded) => loaded ?? again(), again);
}

const TabBar = lazy(() =>
  untilLoaded(() => import("./tab-bar")).then((m) => ({ default: m.TabBar })),
);

/** Tells the frame its HTML has hydrated (or been drawn), once. */
function Drawn({ onDrawn }: { onDrawn: (drawn: true) => void }) {
  useLayoutEffect(() => onDrawn(true), [onDrawn]);
  return null;
}

export function LazyFrame() {
  const pathname = useTabBarPath();
  // This component hydrates with the root, so its first render is the
  // server's page: the one the frame's HTML was drawn for.
  const place = tabBarAt(pathname);
  const here = place?.current ?? null;
  const [drawnFor] = useState(here);
  const [drawn, setDrawn] = useState(false);
  const [afresh, setAfresh] = useState(false);
  // Moved on before the frame hydrated: from here, a new frame.
  if (!drawn && !afresh && here !== drawnFor) setAfresh(true);
  // Offline, the HTML can be another page's (~/lib/served-page): hydrated, its
  // links still say the other tab is current, so it's drawn again.
  if (drawn && !afresh && tabBarServedElsewhere()) setAfresh(true);
  // The same element on every page: the frame's parts read the address
  // themselves. A new one on each address change reaches the boundary as an
  // update, and React, unable to hydrate while the code is still coming, drops
  // the server's HTML for the fallback.
  const frame = useMemo(
    () => (
      <Suspense key={afresh ? "afresh" : "server"} fallback={null}>
        <Drawn onDrawn={setDrawn} />
        <TabBar />
      </Suspense>
    ),
    [afresh],
  );
  if (!place) return null;
  // A box of its own, which hydrates with the root. A phone's drawer can open
  // before the tab bar's code is here, and Base UI marks what's outside it
  // (`data-base-ui-inert`): on the bar's own element, the server's HTML no
  // longer matched when it hydrated.
  return <div>{frame}</div>;
}
