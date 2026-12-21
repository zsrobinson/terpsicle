import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppLink } from "./app-link";

// A link into the app goes through the router only once the product's code is
// here; until then the click is the browser's (app-link.tsx says why).

/** A marketing page with `links`, and an app whose code comes on `arrive`. */
function page(app: string, early = false) {
  let arrive = () => {};
  let fail = (_: Error) => {};
  const code = new Promise<void>((resolve, reject) => {
    arrive = resolve;
    fail = reject;
  });
  const loader = vi.fn(() => code);
  const root = createRootRoute({ component: Outlet });
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: "/",
        component: () => (
          <AppLink to={app} early={early}>
            View
          </AppLink>
        ),
      }),
      createRoute({
        getParentRoute: () => root,
        path: app,
        loader,
        component: () => <Link to="/">The app</Link>,
      }),
    ]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  render(<RouterProvider router={router} />);
  return { arrive, fail, loader };
}

const link = () => screen.findByRole("link", { name: "View" });
/** Whether the page took the click; if not, the browser follows the link. */
const taken = (el: HTMLElement) => !fireEvent.click(el);

beforeEach(() => {
  // The page's own work is done: it's idle at once.
  vi.stubGlobal("requestIdleCallback", (work: () => void) =>
    window.setTimeout(work, 0),
  );
  vi.stubGlobal("cancelIdleCallback", (id: number) => window.clearTimeout(id));
  return () => vi.unstubAllGlobals();
});

describe("a link into the app", () => {
  it("is the browser's until the code someone reached for is here", async () => {
    const { arrive, loader } = page("/one");
    const el = await link();
    expect(el).toHaveAttribute("href", "/one");
    expect(loader).not.toHaveBeenCalled();
    fireEvent.pointerEnter(el);
    await waitFor(() => expect(loader).toHaveBeenCalled());
    expect(taken(el)).toBe(false);
    arrive();
    await waitFor(() => expect(el).toHaveAttribute("data-app-link", "ready"));
    expect(taken(el)).toBe(true);
    // Every way back in opens at once from here, a new link's too.
    fireEvent.click(await screen.findByRole("link", { name: "The app" }));
    expect(await link()).toHaveAttribute("data-app-link", "ready");
  });

  it("loads the code early, once the page is idle, where it's asked to", async () => {
    const { arrive, loader } = page("/two", true);
    const el = await link();
    await waitFor(() => expect(loader).toHaveBeenCalled());
    arrive();
    await waitFor(() => expect(el).toHaveAttribute("data-app-link", "ready"));
  });

  it("waits for a tap when the browser was asked to save data", async () => {
    vi.stubGlobal(
      "navigator",
      Object.assign(Object.create(navigator), {
        connection: { saveData: true },
      }),
    );
    const { loader } = page("/three", true);
    const el = await link();
    // Longer than going idle takes.
    await new Promise((resolve) => window.setTimeout(resolve, 20));
    expect(loader).not.toHaveBeenCalled();
    expect(taken(el)).toBe(false);
  });

  it("stays the browser's when the code didn't come", async () => {
    const { fail, loader } = page("/four");
    const el = await link();
    vi.spyOn(console, "error").mockImplementation(() => {});
    fireEvent.focus(el);
    await waitFor(() => expect(loader).toHaveBeenCalled());
    fail(new Error("offline"));
    await new Promise((resolve) => window.setTimeout(resolve, 20));
    expect(el).toHaveAttribute("data-app-link", "loading");
    expect(taken(el)).toBe(false);
  });

  // Last: a page that lost a file stays that way until it's loaded again.
  it("stays the browser's when a file was lost on the way, though the router says it's loaded", async () => {
    const { arrive, loader } = page("/five");
    const el = await link();
    fireEvent.pointerEnter(el);
    await waitFor(() => expect(loader).toHaveBeenCalled());
    window.dispatchEvent(new Event("vite:preloadError", { cancelable: true }));
    arrive();
    await new Promise((resolve) => window.setTimeout(resolve, 20));
    expect(taken(el)).toBe(false);
    // Reaching for it again changes nothing.
    fireEvent.focus(el);
    await new Promise((resolve) => window.setTimeout(resolve, 20));
    expect(el).toHaveAttribute("data-app-link", "loading");
  });
});
