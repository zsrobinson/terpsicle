// Rendering helpers for the kit's tests. Not used by the app.
import {
  type AnyRouter,
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterContextProvider,
  RouterProvider,
} from "@tanstack/react-router";
import { render } from "@testing-library/react";
import { type ReactNode, useState } from "react";
import { TooltipProvider } from "./tooltip";

/**
 * Renders `node` as the only route of a memory router at `path`, for pieces
 * that draw router `Link`s. The router renders asynchronously: use `findBy…`
 * for the first query.
 */
export function renderInRouter(
  node: ReactNode,
  path = "/",
): ReturnType<typeof render> & { router: AnyRouter } {
  const router = createRouter({
    routeTree: createRootRoute({ component: () => node }),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  return {
    ...render(
      <TooltipProvider delayDuration={0}>
        <RouterProvider router={router} />
      </TooltipProvider>,
    ),
    router,
  };
}

/**
 * A router around `children` without its matches, so they render at once, on
 * the server too: for what a piece with `Link`s draws on its first render.
 */
export function InRouter({ children }: { children: ReactNode }) {
  const [router] = useState(() =>
    createRouter({
      routeTree: createRootRoute(),
      history: createMemoryHistory({ initialEntries: ["/"] }),
    }),
  );
  return (
    <RouterContextProvider router={router}>{children}</RouterContextProvider>
  );
}
