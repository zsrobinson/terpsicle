import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  HeadContent,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { create } from "zustand";
import { useLiveTitle } from "./use-live-title";

// The router draws the title its routes' heads give; useLiveTitle's stands
// over it while it's mounted, whichever of the two changes.

const useName = create<{ name: string }>(() => ({ name: "Schedule A" }));

function Named({ tool }: { tool: string }) {
  const name = useName((s) => s.name);
  useLiveTitle(name ? `${tool} · ${name}` : null);
  return null;
}

const failing = { current: false };

async function open(path: string) {
  const root = createRootRoute({
    head: () => ({ meta: [{ title: "Site" }] }),
    component: () => (
      <>
        <HeadContent />
        <Outlet />
      </>
    ),
  });
  const page = (name: string, live: boolean) =>
    createRoute({
      getParentRoute: () => root,
      path: `/${name}`,
      head: () => ({ meta: [{ title: `${name}, by its route` }] }),
      component: () => (live ? <Named tool={name} /> : null),
    });
  // Its loader fails, so the router draws its title, not its child's.
  const broken = createRoute({
    getParentRoute: () => root,
    path: "/broken",
    head: () => ({ meta: [{ title: "broken, by its route" }] }),
    loader: () => {
      if (failing.current) throw new Error("no data");
    },
    errorComponent: () => null,
  });
  const inside = createRoute({
    getParentRoute: () => broken,
    path: "/inside",
    head: () => ({ meta: [{ title: "inside, by its route" }] }),
    component: () => <Named tool="inside" />,
  });
  const router = createRouter({
    routeTree: root.addChildren([
      broken.addChildren([inside]),
      page("search", true),
      page("problems", true),
      page("privacy", false),
    ]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  render(<RouterProvider router={router as never} />);
  await waitFor(() => expect(router.state.status).toBe("idle"));
  const go = (to: string) => act(() => router.navigate({ to } as never));
  return { router, go };
}

describe("useLiveTitle", () => {
  afterEach(() => {
    cleanup();
    useName.setState({ name: "Schedule A" });
    failing.current = false;
  });

  it("stands over the route's title, and follows what it names", async () => {
    await open("/search");
    expect(document.title).toBe("search · Schedule A");
    act(() => useName.setState({ name: "Backup" }));
    expect(document.title).toBe("search · Backup");
  });

  it("still stands once the router has drawn the next route's title", async () => {
    const { go, router } = await open("/search");
    await go("/problems");
    expect(document.title).toBe("problems · Schedule A");
    await act(async () => router.history.back());
    await waitFor(() => expect(document.title).toBe("search · Schedule A"));
  });

  it("gives the title back to the route when it goes", async () => {
    const { go } = await open("/search");
    await go("/privacy");
    expect(document.title).toBe("privacy, by its route");
    await go("/search");
    expect(document.title).toBe("search · Schedule A");
  });

  it("stands aside while it has nothing better", async () => {
    await open("/search");
    act(() => useName.setState({ name: "" }));
    expect(document.title).toBe("search, by its route");
    act(() => useName.setState({ name: "Backup" }));
    expect(document.title).toBe("search · Backup");
  });

  it("gives back the title the router draws where a route above fails", async () => {
    const { router } = await open("/broken/inside");
    expect(document.title).toBe("inside · Schedule A");
    failing.current = true;
    await act(() => router.invalidate());
    await waitFor(() => expect(document.title).toBe("broken, by its route"));
  });
});
