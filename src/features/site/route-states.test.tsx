import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChunkLoadError } from "~/components/panel-load-boundary";
import { locationWith } from "~/state/testing";
import { TooltipProvider } from "~/ui/tooltip";
import { AppFrame } from "./app-frame";
import { RouteError, RoutePending } from "./route-states";

/** Resolves when the test says so: a loader that's still loading. */
function gate() {
  let open = () => {};
  const wait = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { wait, open };
}

/**
 * A root with pages that fail once, fail with a missing chunk, wait (with
 * each kind of pending), and a page nested in a layout.
 */
function renderRoutes(path: string) {
  let loads = 0;
  const slow = gate();
  const root = createRootRoute({ component: () => <Outlet /> });
  // The frame every page stands in (src/routes/_app.tsx).
  const frame = createRoute({
    getParentRoute: () => root,
    id: "_app",
    component: () => (
      <AppFrame>
        <Outlet />
      </AppFrame>
    ),
  });
  const page = (at: string, options: object) =>
    createRoute({
      getParentRoute: () => frame,
      path: at,
      component: () => <p>Loaded {at}</p>,
      ...options,
    });
  const layout = page("/settings", {
    component: () => (
      <div>
        <p>Settings layout</p>
        <Outlet />
      </div>
    ),
  });
  const nested = createRoute({
    getParentRoute: () => layout,
    path: "/inner",
    loader: () => {
      throw new Error("Nope");
    },
    component: () => <p>Inner</p>,
  });
  const planLayout = page("/plan", {
    component: () => <Outlet />,
    staticData: { pending: "plan" },
    loader: () => slow.wait,
  });
  const router = createRouter({
    routeTree: root.addChildren([
      frame.addChildren([
        page("/flaky", {
          loader: () => {
            loads += 1;
            if (loads === 1) throw new Error("The feed didn't answer");
          },
        }),
        page("/chunk", {
          loader: () => {
            throw new ChunkLoadError(new Error("gone"));
          },
        }),
        page("/bar", { loader: () => slow.wait }),
        page("/reading", {
          loader: () => slow.wait,
          staticData: { pending: "reading" },
        }),
        page("/wide", {
          loader: () => slow.wait,
          staticData: { pending: "reading", column: "wide" },
        }),
        page("/text-broken", {
          loader: () => {
            throw new Error("Nope");
          },
          staticData: { column: "text" },
        }),
        page("/schedule", {
          loader: () => slow.wait,
          staticData: { pending: "schedule" },
        }),
        planLayout.addChildren([
          createRoute({
            getParentRoute: () => planLayout,
            path: "/import",
            staticData: { pending: "reading" },
            component: () => <p>Import</p>,
          }),
        ]),
        layout.addChildren([nested]),
      ]),
    ]),
    history: createMemoryHistory({ initialEntries: [path] }),
    defaultPendingComponent: RoutePending,
    defaultErrorComponent: RouteError,
    defaultPendingMs: 0,
    defaultPendingMinMs: 0,
  });
  render(
    <TooltipProvider delayDuration={0}>
      <RouterProvider router={router} />
    </TooltipProvider>,
  );
  return { open: slow.open };
}

const bar = () => screen.queryByRole("navigation", { name: "Products" });
/** What a page's part of the bar is while it loads: seen, not pressed or read. */
const placeholders = () =>
  document.querySelectorAll<HTMLElement>('[data-slot="bar-placeholder"]');
const skeleton = () => document.querySelector('[data-slot="page-skeleton"]');

// Nobody asked for these pages from a server.
vi.mock("~/lib/session-mark", () => ({ sessionMark: () => "in" }));

afterEach(() => {
  vi.restoreAllMocks();
});

describe("RouteError", () => {
  it("keeps the bar, says what happened, and Try again loads the page", async () => {
    renderRoutes("/flaky");
    expect(
      await screen.findByRole("heading", { name: "This page didn't load" }),
    ).toBeInTheDocument();
    expect(bar()).toBeInTheDocument();
    expect(
      screen.getByText(/^Something went wrong on our side/),
    ).toBeInTheDocument();
    // Never the error's own text: it's for us, not the person.
    expect(screen.queryByText(/feed didn't answer/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Loaded /flaky")).toBeInTheDocument();
  });

  it("stands in the page's own column when the page names one", async () => {
    renderRoutes("/text-broken");
    const heading = await screen.findByRole("heading", {
      name: "This page didn't load",
    });
    expect(heading.closest("main")).toHaveAttribute(
      "data-reading-column",
      "text",
    );
  });

  it("says so when you're offline", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    renderRoutes("/flaky");
    expect(
      await screen.findByText(
        "You're offline. Try again once you're connected.",
      ),
    ).toBeInTheDocument();
  });

  it("says when you're back online, and never reloads a page while you're not", async () => {
    const reload = vi.fn();
    vi.spyOn(window, "location", "get").mockReturnValue(
      locationWith({ reload }),
    );
    const onLine = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    renderRoutes("/chunk");
    await screen.findByText("You're offline. Try again once you're connected.");
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reload).not.toHaveBeenCalled();
    onLine.mockReturnValue(true);
    act(() => void window.dispatchEvent(new Event("online")));
    expect(
      await screen.findByText(/^Part of Terpsicle didn't arrive/),
    ).toBeInTheDocument();
  });

  it("reloads for a chunk that didn't arrive, since a failed import stays failed", async () => {
    const reload = vi.fn();
    vi.spyOn(window, "location", "get").mockReturnValue(
      locationWith({ reload }),
    );
    renderRoutes("/chunk");
    expect(
      await screen.findByText(/^Part of Terpsicle didn't arrive/),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reload).toHaveBeenCalledOnce();
  });

  it("sits in place inside another page, under the one bar", async () => {
    renderRoutes("/settings/inner");
    expect(
      await screen.findByText(/^Something went wrong on our side/),
    ).toBeInTheDocument();
    expect(screen.getByText("Settings layout")).toBeInTheDocument();
    expect(document.querySelectorAll('[data-slot="app-bar"]')).toHaveLength(1);
  });
});

describe("RoutePending", () => {
  it("keeps the bar, one you can use, and an empty page until the page is ready", async () => {
    const { open } = renderRoutes("/bar");
    expect(await screen.findByRole("status")).toHaveTextContent("Loading");
    const drawn = bar();
    expect(drawn).toBeInTheDocument();
    expect(drawn?.closest("[inert]")).toBeNull();
    expect(placeholders()).toHaveLength(0);
    expect(skeleton()).toBeNull();
    open();
    expect(await screen.findByText("Loaded /bar")).toBeInTheDocument();
    // The same bar, not the page's own copy.
    expect(bar()).toBe(drawn);
  });

  it("adds a reading skeleton where the route asks for one", async () => {
    const { open } = renderRoutes("/reading");
    expect(await screen.findByRole("status")).toHaveTextContent("Loading");
    expect(bar()).toBeInTheDocument();
    expect(skeleton()).not.toBeNull();
    open();
    expect(await screen.findByText("Loaded /reading")).toBeInTheDocument();
    expect(skeleton()).toBeNull();
  });

  it("puts the skeleton in the page's own column, so the page doesn't move sideways", async () => {
    const { open } = renderRoutes("/wide");
    expect(await screen.findByRole("status")).toHaveTextContent("Loading");
    expect(skeleton()?.closest("main")).toHaveAttribute(
      "data-reading-column",
      "wide",
    );
    open();
    expect(await screen.findByText("Loaded /wide")).toBeInTheDocument();
  });

  it("holds the scheduler's places in the bar, so it doesn't change shape as it loads", async () => {
    const { open } = renderRoutes("/schedule");
    expect(await screen.findByRole("status")).toHaveTextContent("Loading");
    const drawn = document.querySelector('[data-slot="app-bar"]');
    expect(drawn).toHaveAttribute("data-bar", "schedule");
    // The term and plan on their way where the scheduler will show them,
    // and its actions: drawn, but inert.
    expect(placeholders()).toHaveLength(2);
    for (const part of placeholders()) {
      expect(part).toHaveAttribute("inert");
      expect(part).toHaveAttribute("aria-hidden", "true");
    }
    expect(
      drawn?.querySelectorAll('[data-slot="skeleton"]').length,
    ).toBeGreaterThanOrEqual(2);
    expect(document.querySelectorAll('[data-slot="app-bar"]')).toHaveLength(1);
    open();
    expect(await screen.findByText("Loaded /schedule")).toBeInTheDocument();
    expect(document.querySelector('[data-slot="app-bar"]')).toBe(drawn);
  });

  it("loads as the deepest page asks, not its layout", async () => {
    const { open } = renderRoutes("/plan/import");
    expect(await screen.findByRole("status")).toHaveTextContent("Loading");
    expect(skeleton()).not.toBeNull();
    open();
    expect(await screen.findByText("Import")).toBeInTheDocument();
  });
});
