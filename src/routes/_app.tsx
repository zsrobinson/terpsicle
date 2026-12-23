import { createFileRoute, Outlet } from "@tanstack/react-router";
import { AppFrame } from "~/features/site/app-frame";
import { RouteNotFound } from "~/features/site/route-states";

// The app's frame, round every page but `/`: a layout route with no path of
// its own, so the top bar is mounted once and stays as pages change under it
// (~/features/site/app-frame). `/`, the marketing page, has its own header
// and loads none of this.
export const Route = createFileRoute("/_app")({
  component: AppLayout,
  // A 404 from a page with none of its own (`/courses/nonsense`).
  notFoundComponent: ({ data }) => <RouteNotFound data={data} />,
});

function AppLayout() {
  return (
    <AppFrame>
      <Outlet />
    </AppFrame>
  );
}
