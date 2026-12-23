import { createFileRoute, Outlet } from "@tanstack/react-router";
import { AppFrame } from "~/features/site/app-frame";
import { routeStates } from "~/features/site/lazy-route-states";

const { RouteNotFound } = routeStates();

// The app's frame, round every page but `/`: a layout route with no path of
// its own, so the top bar is mounted once and stays as pages change under it
// (~/features/site/app-frame). `/`, the marketing page, has its own header
// and loads none of this.
export const Route = createFileRoute("/_app")({
  // Nothing paints until the bar's end marker is in; a browser that doesn't
  // know `expect` ignores it. A page can be drawn while its HTML is still
  // arriving, and showed the bar's start alone, then its end a frame later.
  // The marker, not the bar: an element counts from its opening tag.
  head: () => ({
    links: [{ rel: "expect", href: "#app-bar-end", blocking: "render" }],
  }),
  component: AppLayout,
  // A 404 from a page with none of its own (`/courses/nonsense`). Its code
  // loads after the page's, as the root's does (./__root.tsx).
  notFoundComponent: RouteNotFound,
});

function AppLayout() {
  return (
    <AppFrame>
      <Outlet />
    </AppFrame>
  );
}
