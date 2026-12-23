// Rendering helpers for the kit's tests. Not used by the app.
import {
  type AnyRouter,
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterContextProvider,
  type RouterHistory,
  RouterProvider,
} from "@tanstack/react-router";
import { render } from "@testing-library/react";
import { type ReactNode, useState } from "react";
import { TooltipProvider } from "./tooltip";

/**
 * Renders `node` as the only route of a memory router at `path`, for pieces
 * that draw router `Link`s. It renders asynchronously: use `findBy…` for the
 * first query.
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

/**
 * A Back, as the browser's history takes it: asks each blocker, oldest first,
 * and where one blocks it, moves forward again.
 */
export async function pressBack(
  history: RouterHistory,
): Promise<"stays" | "leaves"> {
  const at = history.location;
  for (const { blockerFn } of history._getBlockers())
    if (
      await blockerFn({ currentLocation: at, nextLocation: at, action: "BACK" })
    ) {
      window.dispatchEvent(new PopStateEvent("popstate"));
      return "stays";
    }
  return "leaves";
}
