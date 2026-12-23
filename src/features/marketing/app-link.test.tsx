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

// A link into the app goes through the router only once the product is here;
// until then the click is the browser's (app-link.tsx says why).

/** Something on its way, until the test says it came or failed. */
function parcel() {
  let arrive = () => {};
  let fail = (_: Error) => {};
  const here = new Promise<void>((resolve, reject) => {
    arrive = resolve;
    fail = reject;
  });
  return { arrive, fail, ask: vi.fn(() => here) };
}

/**
 * A marketing page with links to `/one` (two of them) and `/two`, whose code
 * comes when the test says. `data` gives `/one` something to read as it opens.
 */
async function page({
  early = false,
  data,
  opensAtOnce = false,
}: {
  early?: boolean;
  data?: () => Promise<void>;
  opensAtOnce?: boolean;
} = {}) {
  const { AppLink } = await import("./app-link");
  const one = parcel();
  const two = parcel();
  const root = createRootRoute({ component: Outlet });
  const app = (path: string, code: () => Promise<void>, loader = data) =>
    createRoute({
      getParentRoute: () => root,
      path,
      ...(loader ? { loader, staticData: { opensAtOnce } } : {}),
      // As the router's own split components are: `preload` brings the code.
      component: Object.assign(() => <Link to="/">The app</Link>, {
        preload: code,
      }),
    });
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: "/",
        component: () => (
          <>
            <AppLink to="/one" early={early}>
              View
            </AppLink>
            <AppLink to="/one">Open</AppLink>
            <AppLink to="/two">View two</AppLink>
          </>
        ),
      }),
      app("/one", one.ask),
      app("/two", two.ask, undefined),
    ]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  render(<RouterProvider router={router} />);
  return { one, two };
}

const link = (name = "View") => screen.findByRole("link", { name });
/** Whether the page took the click; if not, the browser follows the link. */
const taken = (el: HTMLElement) => !fireEvent.click(el);
const isReady = (el: HTMLElement) =>
  waitFor(() => expect(el).toHaveAttribute("data-app-link", "ready"));
/** Longer than going idle, or a parcel's news, takes. */
const aMoment = () => new Promise((resolve) => window.setTimeout(resolve, 20));
/** The head script's news that a file didn't come (~/lib/load-recovery). */
const loseAFile = () =>
  window.dispatchEvent(new Event("vite:preloadError", { cancelable: true }));

beforeEach(() => {
  // What has come is the page's to remember: each test is a new page.
  vi.resetModules();
  // The page's own work is done: it's idle at once.
  vi.stubGlobal("requestIdleCallback", (work: () => void) =>
    window.setTimeout(work, 0),
  );
  vi.stubGlobal("cancelIdleCallback", (id: number) => window.clearTimeout(id));
  return () => vi.unstubAllGlobals();
});

describe("a link into the app", () => {
  it("is the browser's until the product someone reached for is here", async () => {
    const { one } = await page();
    const el = await link();
    expect(el).toHaveAttribute("href", "/one");
    expect(one.ask).not.toHaveBeenCalled();
    fireEvent.pointerEnter(el);
    await waitFor(() => expect(one.ask).toHaveBeenCalled());
    expect(taken(el)).toBe(false);
    one.arrive();
    await isReady(el);
    expect(taken(el)).toBe(true);
    // Every way back in opens at once from here, a new link's too.
    fireEvent.click(await screen.findByRole("link", { name: "The app" }));
    expect(await link()).toHaveAttribute("data-app-link", "ready");
  });

  it("changes with every other link to the same product, and no other's", async () => {
    const { one } = await page();
    fireEvent.pointerEnter(await link());
    one.arrive();
    await isReady(await link("Open"));
    expect(await link("View two")).toHaveAttribute("data-app-link", "loading");
  });

  it("loads the code early, once the page is idle, where it's asked to", async () => {
    const { one } = await page({ early: true });
    await waitFor(() => expect(one.ask).toHaveBeenCalled());
    one.arrive();
    await isReady(await link());
  });

  it("is ready with the code alone where the loader never keeps a click waiting", async () => {
    const data = vi.fn(() => Promise.resolve());
    const { one } = await page({ early: true, data, opensAtOnce: true });
    await waitFor(() => expect(one.ask).toHaveBeenCalled());
    one.arrive();
    await isReady(await link());
    expect(data).not.toHaveBeenCalled();
  });

  it("reads a product's data only when someone reaches for it", async () => {
    const data = vi.fn(async () => {});
    const { one } = await page({ early: true, data });
    const el = await link();
    await waitFor(() => expect(one.ask).toHaveBeenCalled());
    one.arrive();
    await aMoment();
    expect(data).not.toHaveBeenCalled();
    // Its code alone would leave a click waiting for the data.
    expect(taken(el)).toBe(false);
    fireEvent.pointerEnter(el);
    await isReady(el);
    expect(data).toHaveBeenCalled();
  });

  it("waits for a tap when the browser was asked to save data", async () => {
    vi.stubGlobal(
      "navigator",
      Object.assign(Object.create(navigator), {
        connection: { saveData: true },
      }),
    );
    const { one } = await page({ early: true });
    const el = await link();
    await aMoment();
    expect(one.ask).not.toHaveBeenCalled();
    expect(taken(el)).toBe(false);
  });

  it("stays the browser's when the code didn't come", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { one } = await page({ early: true });
    const el = await link();
    await waitFor(() => expect(one.ask).toHaveBeenCalled());
    one.fail(new Error("offline"));
    await aMoment();
    expect(el).toHaveAttribute("data-app-link", "loading");
    expect(taken(el)).toBe(false);
  });

  it("stays the browser's when a file was lost on the way, though the router says it's loaded", async () => {
    const { one } = await page();
    const el = await link();
    fireEvent.pointerEnter(el);
    await waitFor(() => expect(one.ask).toHaveBeenCalled());
    loseAFile();
    one.arrive();
    await aMoment();
    expect(taken(el)).toBe(false);
    // Reaching for it again changes nothing.
    fireEvent.focus(el);
    await aMoment();
    expect(el).toHaveAttribute("data-app-link", "loading");
  });

  it("isn't held back by a file lost for something else", async () => {
    const { one, two } = await page();
    fireEvent.pointerEnter(await link());
    await waitFor(() => expect(one.ask).toHaveBeenCalled());
    loseAFile();
    one.arrive();
    await aMoment();
    // `/one` lost its file; `/two` hadn't been asked for.
    const el = await link("View two");
    fireEvent.pointerEnter(el);
    two.arrive();
    await isReady(el);
    expect(await link()).toHaveAttribute("data-app-link", "loading");
  });
});
