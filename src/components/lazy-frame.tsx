import { useRouterState } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { tabBarAt } from "~/core/routing/tab-bar";

// The app's frame around a page: the desktop sidebar (./app-sidebar) and
// the phone's tab bar (./tab-bar), in their own chunks, asked for only on a
// page that has them: `/` (the marketing page), sign-in and admin never load
// them (scripts/check-bundle.ts). The server renders both into the page, and
// the browser keeps that HTML while the chunks arrive, so neither flashes in.
//
// Their HTML is drawn for the server's page's product. If the page moves to
// another product before the chunks arrive (a link in the page), hydrating
// it for the new one wouldn't match (its links say which is current), and
// React would throw away the whole page's HTML to draw it again. So it
// isn't hydrated then: the frame is drawn afresh for the new page instead,
// over an empty sidebar of the same width. Within a product (`/schedule`
// settling on `/schedule/courses?term=…` on a first visit) the frame is the
// same, and it hydrates as usual: drawing it afresh there took the tab bar
// away while it loaded, and the drawer measured itself without it.
//
// Before the page in the document, so the keyboard and a screen reader's
// landmarks reach the products first; only one of the two shows at a width.

/** The sidebar's frame: its place, width and fill (styles.css's `--app-sidebar-width`). */
export const APP_SIDEBAR_FRAME =
  "@container fixed inset-y-0 left-0 z-30 hidden w-(--app-sidebar-width) flex-col border-hairline border-r bg-band pt-(--safe-top) md:flex";

/** The sidebar's place, empty, while a frame drawn afresh waits for its code. */
function EmptySidebar() {
  return (
    <div
      aria-hidden="true"
      data-app-sidebar-frame=""
      className={APP_SIDEBAR_FRAME}
    />
  );
}

/**
 * A chunk that never fails: one that doesn't arrive (offline, or a deploy
 * removed it) is asked for again each time the browser comes back online,
 * and until then the frame waits. Its server HTML stays as it is meanwhile,
 * with links that work as plain links. A failed `lazy()` reached the
 * router's failure state instead and took the page with it.
 */
function untilLoaded<T>(load: () => Promise<T>): Promise<T> {
  return load().catch(
    () =>
      new Promise<T>((resolve) => {
        const retry = () => {
          window.removeEventListener("online", retry);
          resolve(untilLoaded(load));
        };
        window.addEventListener("online", retry);
      }),
  );
}

const AppSidebar = lazy(() =>
  untilLoaded(() => import("./app-sidebar")).then((m) => ({
    default: m.AppSidebar,
  })),
);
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
      <Suspense key={afresh ? "afresh" : "server"} fallback={<EmptySidebar />}>
        <Drawn onDrawn={setDrawn} />
        <AppSidebar />
        <TabBar />
      </Suspense>
    ),
    [afresh],
  );
  if (!place) return null;
  return frame;
}
