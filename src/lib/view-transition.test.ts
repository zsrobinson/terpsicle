import type { AnyRouter, ParsedLocation } from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  defaultViewTransition,
  historyFollower,
  holdTransitions,
  settleViewTransitions,
  supportsTypedViewTransitions,
  viewTransitionTypes,
} from "./view-transition";

// The browser's side of the router's view transitions: typed ones only,
// the type on <html> while one runs, and none where something else moves. The type rules themselves are
// ~/core/routing/view-transition's.

const at = (
  pathname: string,
  index: number,
  search: Record<string, unknown> = {},
): ParsedLocation =>
  ({
    pathname,
    search,
    href: pathname,
    state: { __TSR_index: index, __TSR_key: `${pathname}#${index}` },
  }) as unknown as ParsedLocation;

interface FakeTransition {
  update: () => unknown;
  types: string[];
  finish: () => void;
}

describe("without transition types", () => {
  it("leaves navigations alone", () => {
    expect(supportsTypedViewTransitions()).toBe(false);
    expect(defaultViewTransition()).toBe(false);
  });
});

describe("with transition types", () => {
  let started: FakeTransition[] = [];
  const skip = vi.fn();
  beforeEach(() => {
    started = [];
    skip.mockClear();
    vi.spyOn(CSS, "supports").mockReturnValue(true);
    (
      document as unknown as { startViewTransition: unknown }
    ).startViewTransition = vi.fn(
      (arg: { update: () => unknown; types: string[] }) => {
        let finish = () => {};
        const finished = new Promise<void>((resolve) => {
          finish = resolve;
        });
        started.push({ ...arg, finish });
        return {
          updateCallbackDone: Promise.resolve(),
          ready: Promise.resolve(),
          finished,
          skipTransition: skip,
        };
      },
    );
    // A phone, without Reduce Motion: only a phone's push and pop move.
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query: string) =>
        ({ matches: query.includes("max-width") }) as MediaQueryList,
    );
  });
  afterEach(() => {
    delete (document as unknown as { startViewTransition?: unknown })
      .startViewTransition;
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  /** What the router does with `types`: calls it, then starts the transition. */
  function navigate(from: ParsedLocation, to: ParsedLocation) {
    const types = viewTransitionTypes({ fromLocation: from, toLocation: to });
    if (types === false) return false;
    document.startViewTransition({ update: () => undefined, types });
    return types;
  }

  it("gives the router a types function", () => {
    const options = defaultViewTransition();
    expect(options && typeof options.types).toBe("function");
  });

  it("names the type on <html> while the transition runs", async () => {
    expect(navigate(at("/reviews", 1), at("/reviews/cmsc351", 2))).toEqual([
      "push",
    ]);
    expect(document.documentElement.dataset.vtType).toBe("push");
    await Promise.resolve();
    started.at(-1)?.finish();
    await vi.waitFor(() =>
      expect(document.documentElement.dataset.vtType).toBeUndefined(),
    );
  });

  it("ends for a press on it, so a tap lands, and not for a double tap on what started it", async () => {
    const press = (target: Element, x: number, y: number) =>
      target.dispatchEvent(
        new MouseEvent("pointerdown", {
          bubbles: true,
          clientX: x,
          clientY: y,
        }),
      );
    defaultViewTransition();
    // Back, in the page; while the pop plays, every point is <html>'s.
    press(document.body, 26, 24);
    navigate(at("/reviews/demo", 21), at("/reviews", 20));
    await Promise.resolve();
    await Promise.resolve();
    press(document.documentElement, 28, 25);
    expect(skip).not.toHaveBeenCalled();
    // The same row again, a while later, is meant.
    const later = vi
      .spyOn(performance, "now")
      .mockReturnValue(performance.now() + 2_000);
    press(document.documentElement, 28, 25);
    expect(skip).toHaveBeenCalledTimes(1);
    later.mockRestore();
    press(document.documentElement, 120, 280);
    expect(skip).toHaveBeenCalledTimes(2);
    started.at(-1)?.finish();
    await vi.waitFor(() =>
      expect(document.documentElement.dataset.vtType).toBeUndefined(),
    );
    press(document.documentElement, 200, 400);
    expect(skip).toHaveBeenCalledTimes(2);
  });

  it("starts nothing for search params on one screen", () => {
    expect(
      navigate(at("/reviews", 1), at("/reviews", 1, { q: "kruskal" })),
    ).toBe(false);
    expect(started).toHaveLength(0);
  });

  it("starts none where the drawer moves instead, and asks only of a push or Back", () => {
    const when = vi.fn(() => true);
    const stop = holdTransitions(when);
    navigate(at("/schedule/courses", 3), at("/schedule/course/CMSC351", 4));
    expect(when).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "push",
        to: expect.objectContaining({ pathname: "/schedule/course/CMSC351" }),
      }),
    );
    expect(started).toHaveLength(0);
    stop();
    navigate(at("/schedule/course/CMSC351", 4), at("/schedule/courses", 3));
    expect(started).toHaveLength(1);
    started[0]?.finish();
  });

  /** The marketing page's sample, `top` px down a 768px window. */
  function sampleAt(top: number) {
    document.body.innerHTML = `<main><div data-vt-sample></div></main>`;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      x: 0,
      y: top,
      top,
      bottom: top + 500,
      left: 0,
      right: 600,
      width: 600,
      height: 500,
      toJSON: () => ({}),
    });
    return document.querySelector<HTMLElement>("[data-vt-sample]");
  }

  it("grows the marketing page's sample into the app, on a desktop too", async () => {
    vi.spyOn(window, "matchMedia").mockReturnValue({
      matches: false,
    } as MediaQueryList);
    const router = {
      resolved: new Set<() => void>(),
      subscribe(_event: string, fn: () => void) {
        this.resolved.add(fn);
        return () => this.resolved.delete(fn);
      },
    };
    settleViewTransitions(router as unknown as AnyRouter);
    const sample = sampleAt(100);
    expect(navigate(at("/", 10), at("/schedule", 11))).toEqual(["enter"]);
    expect(sample?.style.viewTransitionName).toBe("app");
    expect(document.body.style.viewTransitionName).toBe("");
    // The app rendered: the name is its page's now, and only its.
    for (const fn of router.resolved) fn();
    expect(sample?.style.viewTransitionName).toBe("");
    expect(document.body.style.viewTransitionName).toBe("app");
    await Promise.resolve();
    started.at(-1)?.finish();
    await vi.waitFor(() =>
      expect(document.body.style.viewTransitionName).toBe(""),
    );
  });

  it("opens the app at once with no sample on screen to grow", () => {
    const sample = sampleAt(-400);
    expect(navigate(at("/", 12), at("/schedule", 13))).toBe(false);
    expect(sample?.style.viewTransitionName).toBe("");
    sampleAt(700);
    expect(navigate(at("/", 12), at("/schedule", 13))).toBe(false);
    document.body.innerHTML = "";
    expect(navigate(at("/", 12), at("/schedule", 13))).toBe(false);
    expect(document.documentElement.dataset.vtType).toBeUndefined();
  });

  /** The window's scroll, which Safari may move on its own. */
  function windowScroll() {
    const at = { y: 0 };
    vi.spyOn(window, "scrollY", "get").mockImplementation(() => at.y);
    vi.spyOn(window, "scrollX", "get").mockReturnValue(0);
    vi.spyOn(window, "scrollTo").mockImplementation(((
      options: ScrollToOptions,
    ) => {
      at.y = options.top ?? at.y;
    }) as typeof window.scrollTo);
    const scroll = (y: number) => {
      at.y = y;
      window.dispatchEvent(new Event("scroll"));
    };
    return { at, scroll };
  }

  it("keeps the window where the router put it while the new page shows", async () => {
    const { at: place, scroll } = windowScroll();
    // The router scrolled the new page to its top inside the update.
    navigate(at("/reviews", 16), at("/reviews/demo", 17));
    await vi.waitFor(() => expect(started).toHaveLength(1));
    await Promise.resolve();
    // Safari puts back where the old page was as it shows the new one.
    scroll(50);
    expect(place.y).toBe(0);
    started.at(-1)?.finish();
    await vi.waitFor(() =>
      expect(document.documentElement.dataset.vtType).toBeUndefined(),
    );
    // Then the page scrolls as it's scrolled.
    scroll(80);
    expect(place.y).toBe(80);
  });

  it("leaves the window to a newer navigation's transition", async () => {
    const { at: place, scroll } = windowScroll();
    navigate(at("/reviews", 18), at("/reviews/demo", 19));
    await Promise.resolve();
    await Promise.resolve();
    // Back, to where the router put the window on /reviews.
    place.y = 300;
    navigate(at("/reviews/demo", 19), at("/reviews", 18));
    await Promise.resolve();
    await Promise.resolve();
    started[0]?.finish();
    scroll(320);
    expect(place.y).toBe(300);
    started[1]?.finish();
  });

  it("forgets a render step when the router's next navigation has none", () => {
    const router = {
      resolved: new Set<() => void>(),
      subscribe(_event: string, fn: () => void) {
        this.resolved.add(fn);
        return () => this.resolved.delete(fn);
      },
    };
    settleViewTransitions(router as unknown as AnyRouter);
    sampleAt(100);
    expect(navigate(at("/", 14), at("/schedule", 15))).toEqual(["enter"]);
    // The next navigation has no transition (search params only)…
    navigate(at("/schedule", 15), at("/schedule", 15, { x: 1 }));
    // …so its render doesn't name the page.
    for (const fn of router.resolved) fn();
    expect(document.body.style.viewTransitionName).toBe("");
  });
});

describe("historyFollower", () => {
  interface Started {
    types: string[];
    update: () => Promise<void> | void;
    skipTransition: ReturnType<typeof vi.fn>;
    finish: () => void;
  }
  let started: Started[] = [];
  /** The phone layout (a desktop's scheduler runs no transitions). */
  let phone = true;

  beforeEach(() => {
    started = [];
    phone = true;
    vi.spyOn(CSS, "supports").mockReturnValue(true);
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query: string) =>
        ({ matches: query.includes("max-width") && phone }) as MediaQueryList,
    );
    (
      document as unknown as { startViewTransition: unknown }
    ).startViewTransition = vi.fn(
      (arg: { update: () => Promise<void> | void; types: string[] }) => {
        let finish = () => {};
        const finished = new Promise<void>((resolve) => {
          finish = resolve;
        });
        let abort = (_reason: unknown) => {};
        const ready = new Promise<void>((_resolve, reject) => {
          abort = reject;
        });
        // The browser calls `update` a frame later: tests call it by hand.
        // Skipped, it rejects `ready` as the browser does: left unhandled,
        // that's an unhandled rejection, which fails the run.
        const skipTransition = vi.fn(() => {
          abort(new DOMException("Transition was skipped", "AbortError"));
          finish();
        });
        started.push({ ...arg, skipTransition, finish });
        return {
          updateCallbackDone: Promise.resolve(),
          ready,
          finished,
          skipTransition,
        };
      },
    );
  });
  afterEach(() => {
    delete (document as unknown as { startViewTransition?: unknown })
      .startViewTransition;
    vi.restoreAllMocks();
  });

  /** Just enough of the router: its history, and `onResolved`. */
  function fakeRouter(first: ParsedLocation) {
    let location = first;
    const moves = new Set<() => void>();
    const router = {
      history: {
        get location() {
          return location;
        },
        subscribe(fn: () => void) {
          moves.add(fn);
          return () => moves.delete(fn);
        },
      },
      parseLocation: (l: ParsedLocation) => l,
      subscribe: () => () => undefined,
    };
    return {
      router: router as unknown as AnyRouter,
      go(next: ParsedLocation) {
        location = next;
        for (const fn of [...moves]) fn();
      },
    };
  }

  const search = at("/schedule/search", 3);
  const course = (code: string, index = 4) =>
    at(`/schedule/course/${code}`, index, { tab: "search" });

  function follow(first: ParsedLocation) {
    const fake = fakeRouter(first);
    const follower = historyFollower(fake.router);
    const onChange = vi.fn();
    follower.subscribe(onChange);
    const path = () => follower.getSnapshot().pathname;
    return { ...fake, onChange, path };
  }

  it("shows a push inside its transition's update, not before", async () => {
    const view = follow(search);
    view.go(course("CMSC131"));
    expect(started.map((s) => s.types)).toEqual([["push"]]);
    // The old place is what gets captured first.
    expect(view.path()).toBe("/schedule/search");
    expect(view.onChange).not.toHaveBeenCalled();
    await started[0]?.update();
    expect(view.path()).toBe("/schedule/course/CMSC131");
    expect(view.onChange).toHaveBeenCalledTimes(1);
  });

  it("skips a push that Back undid before it showed", async () => {
    const view = follow(search);
    view.go(course("CMSC131"));
    view.go(search);
    expect(started[0]?.skipTransition).toHaveBeenCalled();
    // Nothing else starts: the view never left Search.
    expect(started).toHaveLength(1);
    await started[0]?.update();
    expect(view.path()).toBe("/schedule/search");
    expect(view.onChange).not.toHaveBeenCalled();
  });

  it("skips its waiting push when Safari animates a swipe Back", async () => {
    const view = follow(search);
    view.go(course("CMSC131"));
    const swipe = new PopStateEvent("popstate");
    Object.defineProperty(swipe, "hasUAVisualTransition", { value: true });
    window.dispatchEvent(swipe);
    view.go(search);
    expect(started[0]?.skipTransition).toHaveBeenCalled();
    expect(started).toHaveLength(1);
    await started[0]?.update();
    expect(view.path()).toBe("/schedule/search");
  });

  it("forgets a swipe that a sheet blocked, so the next move still animates", () => {
    const view = follow(search);
    // Safari's swipe Back, which an open sheet blocks; the router steps
    // forward again, with no swipe.
    const swipe = new PopStateEvent("popstate");
    Object.defineProperty(swipe, "hasUAVisualTransition", { value: true });
    window.dispatchEvent(swipe);
    window.dispatchEvent(new PopStateEvent("popstate"));
    view.go(course("CMSC131"));
    expect(started.map((s) => s.types)).toEqual([["push"]]);
  });

  it("gives a waiting move up to a later one, which starts from where the view is", async () => {
    const view = follow(search);
    view.go(course("CMSC131"));
    view.go(course("CMSC132", 5));
    expect(started[0]?.skipTransition).toHaveBeenCalled();
    expect(started.map((s) => s.types)).toEqual([["push"], ["push"]]);
    // The skipped one's update renders nothing.
    await started[0]?.update();
    expect(view.path()).toBe("/schedule/search");
    await started[1]?.update();
    expect(view.path()).toBe("/schedule/course/CMSC132");
    expect(view.onChange).toHaveBeenCalledTimes(1);
  });

  it("holds its place when leaving for another product", () => {
    const view = follow(course("CMSC131"));
    view.go(at("/reviews", 5));
    expect(started).toHaveLength(0);
    expect(view.path()).toBe("/schedule/course/CMSC131");
    expect(view.onChange).not.toHaveBeenCalled();
  });

  it("moves at once on a desktop, where a transition would block clicks", () => {
    phone = false;
    const view = follow(search);
    view.go(course("CMSC131"));
    expect(started).toHaveLength(0);
    expect(view.path()).toBe("/schedule/course/CMSC131");
    expect(view.onChange).toHaveBeenCalledTimes(1);
    // …and the router's own transition leaves it alone too.
    expect(
      viewTransitionTypes({
        fromLocation: search,
        toLocation: course("CMSC131"),
      }),
    ).toBe(false);
  });

  it("follows a replace at once, without a transition", () => {
    const view = follow(at("/schedule", 2));
    view.go(at("/schedule/problems", 2));
    expect(started).toHaveLength(0);
    expect(view.path()).toBe("/schedule/problems");
    expect(view.onChange).toHaveBeenCalledTimes(1);
  });
});
