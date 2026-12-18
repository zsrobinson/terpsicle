import { useRouterState } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { tabBarAt } from "~/core/routing/tab-bar";

// The app's frame around a page: the phone's tab bar (./tab-bar), in its own
// chunk, asked for only on a page that has it: `/` (the marketing page),
// sign-in and admin never load it (scripts/check-bundle.ts). The server
// renders it into the page, and the browser keeps that HTML while the chunk
// arrives, so it doesn't flash in. (From md the top bar is the frame,
// ./app-bar: docs/decisions.md "One top bar on every page".)
//
// Their HTML is drawn for the server's page's product. If the page moves to
// another product before the chunks arrive (a link in the page), hydrating
// it for the new one wouldn't match (its links say which is current), and
// React would throw away the whole page's HTML to draw it again. So it
// isn't hydrated then: the frame is drawn afresh for the new page instead. Within a product (`/schedule`
// settling on `/schedule/courses?term=…` on a first visit) the frame is the
// same, and it hydrates as usual: drawing it afresh there took the tab bar
// away while it loaded, and the drawer measured itself without it.
//
// Before the page in the document, so the keyboard and a screen reader's
// landmarks reach the products first.

/**
 * A chunk that never fails: one that doesn't arrive (offline, or a deploy
 * removed it) is asked for again when the browser comes back online, and,
 * where it failed though the browser says it's online (a dropped request,
 * or one that failed after "online" had already fired, which nothing would
 * have asked again: review round 10), after a wait that doubles up to 30s.
 * Until then the frame waits. Its server HTML stays as it is meanwhile,
 * with links that work as plain links, and that's where it rests where a
 * browser keeps the failed fetch for the page's life (Chromium 153 does):
 * never a reload to force it, which could lose what's being typed
 * (docs/decisions.md, "A frame whose code didn't arrive stays as served").
 * A failed `lazy()` reached the router's failure state instead and took
 * the page with it.
 */
function untilLoaded<T>(load: () => Promise<T>, wait = 1000): Promise<T> {
  return load().catch(
    () =>
      new Promise<T>((resolve) => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const retry = () => {
          window.removeEventListener("online", retry);
          clearTimeout(timer);
          resolve(untilLoaded(load, Math.min(wait * 2, 30_000)));
        };
        window.addEventListener("online", retry);
        if (navigator.onLine) timer = setTimeout(retry, wait);
      }),
  );
}

const TabBar = lazy(() =>
  untilLoaded(() => import("./tab-bar")).then((m) => ({ default: m.TabBar })),
);

/** Tells the frame its HTML has hydrated (or been drawn), once. */
function Drawn({ onDrawn }: { onDrawn: (drawn: true) => void }) {
  useEffect(() => onDrawn(true), [onDrawn]);
  return null;
}

export function LazyFrame() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  // This component hydrates with the root, so its first render is the
  // server's page: the one the frame's HTML was drawn for.
  const place = tabBarAt(pathname);
  const here = place?.current ?? null;
  const [drawnFor] = useState(here);
  const [drawn, setDrawn] = useState(false);
  const [afresh, setAfresh] = useState(false);
  // Moved on before the frame hydrated: from here, a new frame.
  if (!drawn && !afresh && here !== drawnFor) setAfresh(true);
  // The same element on every page: the frame's parts read the address
  // themselves. A new one each time the address changed reached the
  // boundary as an update, and React, unable to hydrate it while its code
  // was still coming, dropped the server's HTML for the fallback: the tab
  // bar went away on a first visit, as `/schedule` settled.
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
  return <div className="contents">{frame}</div>;
}
