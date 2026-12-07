import { useRouterState } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useState } from "react";
import { tabBarAt } from "~/core/routing/tab-bar";

// The app's frame around a page: the desktop sidebar (./app-sidebar) and
// the phone's tab bar (./tab-bar), in their own chunks, asked for only on a
// page that has them: `/` (the marketing page), sign-in and admin never load
// them (scripts/check-bundle.ts). The server renders both into the page, and
// the browser keeps that HTML while the chunks arrive, so neither flashes in.
//
// Their HTML is the server's page's. If the page changes before the chunks
// arrive (a link in the page, or the sidebar's own while it's still HTML),
// hydrating it for the new page wouldn't match (its links say which page is
// current), and React would throw away the whole page's HTML to draw it
// again. So it isn't hydrated then: the frame is drawn afresh for the new
// page instead, over an empty sidebar of the same width.
//
// Before the page in the document, so the keyboard and a screen reader's
// landmarks reach the products first; only one of the two shows at a width.

const AppSidebar = lazy(() =>
  import("./app-sidebar").then((m) => ({ default: m.AppSidebar })),
);
const TabBar = lazy(() =>
  import("./tab-bar").then((m) => ({ default: m.TabBar })),
);

/** The sidebar's frame: its place, width and fill (styles.css's `--app-sidebar-width`). */
export const APP_SIDEBAR_FRAME =
  "@container fixed inset-y-0 left-0 z-30 hidden w-(--app-sidebar-width) flex-col border-hairline border-r bg-band pt-(--safe-top) md:flex";

/** Tells the frame its HTML has hydrated (or been drawn), once. */
function Drawn({ onDrawn }: { onDrawn: (drawn: true) => void }) {
  useEffect(() => onDrawn(true), [onDrawn]);
  return null;
}

export function LazyFrame() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  // This component hydrates with the root, so its first render is the
  // server's page: the one the frame's HTML was drawn for.
  const [drawnFor] = useState(pathname);
  const [drawn, setDrawn] = useState(false);
  const [afresh, setAfresh] = useState(false);
  // Moved on before the frame hydrated: from here, a new frame.
  if (!drawn && !afresh && pathname !== drawnFor) setAfresh(true);
  if (!tabBarAt(pathname)) return null;
  return (
    <Suspense
      key={afresh ? "afresh" : "server"}
      fallback={
        <div
          aria-hidden="true"
          data-app-sidebar-frame=""
          className={APP_SIDEBAR_FRAME}
        />
      }
    >
      <Drawn onDrawn={setDrawn} />
      <AppSidebar />
      <TabBar />
    </Suspense>
  );
}
