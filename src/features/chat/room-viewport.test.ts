import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { roomHolds, scrollsInside, useRoomViewport } from "./room-viewport";

// What a phone's browser reports while the keyboard comes and goes.
class FakeViewport extends EventTarget {
  height = 664;
  offsetTop = 0;
  move(height: number, offsetTop: number) {
    this.height = height;
    this.offsetTop = offsetTop;
    this.dispatchEvent(new Event("resize"));
    this.dispatchEvent(new Event("scroll"));
  }
}

describe("useRoomViewport", () => {
  afterEach(() => vi.unstubAllGlobals());

  const pinned = (on: boolean) => {
    const vv = new FakeViewport();
    vi.stubGlobal("visualViewport", vv);
    const el = document.createElement("div");
    const view = renderHook(({ on }) => useRoomViewport({ current: el }, on), {
      initialProps: { on },
    });
    const vars = () => [
      el.style.getPropertyValue("--room-top"),
      el.style.getPropertyValue("--room-height"),
    ];
    return { vv, view, vars };
  };

  it("follows the keyboard up, and back to where the room rested", () => {
    const { vv, vars } = pinned(true);
    expect(vars()).toEqual(["0px", "664px"]);
    act(() => vv.move(373, 310));
    expect(vars()).toEqual(["310px", "373px"]);
    act(() => vv.move(664, 0));
    expect(vars()).toEqual(["0px", "664px"]);
  });

  it("leaves the page alone when it's off, and lets go when it turns off", () => {
    const { vv, view, vars } = pinned(false);
    act(() => vv.move(373, 310));
    expect(vars()).toEqual(["", ""]);
    view.rerender({ on: true });
    expect(vars()).toEqual(["310px", "373px"]);
    view.rerender({ on: false });
    expect(vars()).toEqual(["", ""]);
    act(() => vv.move(664, 0));
    expect(vars()).toEqual(["", ""]);
  });

  it("puts the window back when the browser scrolls it under a pinned room", () => {
    const scrollTo = vi.fn();
    vi.stubGlobal("scrollTo", scrollTo);
    const { view } = pinned(true);
    // Safari's scroll for a field it measured under the keyboard to come.
    vi.stubGlobal("scrollY", 310);
    act(() => {
      window.dispatchEvent(new Event("scroll"));
    });
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    // Its own scroll back lands at the top: nothing more to do.
    scrollTo.mockClear();
    vi.stubGlobal("scrollY", 0);
    act(() => {
      window.dispatchEvent(new Event("scroll"));
    });
    expect(scrollTo).not.toHaveBeenCalled();
    // Out of the room the page scrolls as it likes.
    view.rerender({ on: false });
    vi.stubGlobal("scrollY", 200);
    act(() => {
      window.dispatchEvent(new Event("scroll"));
    });
    expect(scrollTo).not.toHaveBeenCalled();
  });
});

describe("a drag in the room", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });
  /** A box that scrolls: `height` of `content`, scrolled to `top`. */
  const scroller = (height: number, content: number, top: number) => {
    const el = document.createElement("div");
    el.style.overflowY = "auto";
    Object.defineProperties(el, {
      clientHeight: { value: height },
      scrollHeight: { value: content },
      scrollTop: { value: top },
    });
    return el;
  };
  const room = (inside: HTMLElement) => {
    const root = document.createElement("div");
    const row = document.createElement("p");
    inside.append(row);
    root.append(inside);
    document.body.append(root);
    return { root, row };
  };

  it("goes to the messages while they have somewhere to scroll", () => {
    const { root, row } = room(scroller(300, 900, 200));
    expect(scrollsInside(row, root, 40)).toBe(true);
    expect(scrollsInside(row, root, -40)).toBe(true);
  });

  it("stays the room's at an end the drag can't pass, and in an empty room", () => {
    const top = room(scroller(300, 900, 0));
    expect(scrollsInside(top.row, top.root, 40)).toBe(false);
    expect(scrollsInside(top.row, top.root, -40)).toBe(true);
    const empty = room(scroller(300, 300, 0));
    expect(scrollsInside(empty.row, empty.root, 40)).toBe(false);
    expect(scrollsInside(empty.row, empty.root, -40)).toBe(false);
  });

  it("is the room's where nothing scrolls at all", () => {
    const { root, row } = room(document.createElement("div"));
    expect(scrollsInside(row, root, 40)).toBe(false);
  });
});

describe("which drags the room keeps", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });
  // An empty room: nothing inside scrolls, so an up-and-down drag would go
  // on to the window.
  const empty = () => {
    const root = document.createElement("div");
    const row = document.createElement("p");
    root.append(row);
    document.body.append(root);
    return { root, row };
  };

  it("waits out a wobble before judging", () => {
    const { root, row } = empty();
    expect(roomHolds(row, root, 0, 0)).toBeNull();
    expect(roomHolds(row, root, 2, -3)).toBeNull();
  });

  it("keeps an up-and-down drag that would move the window", () => {
    const { root, row } = empty();
    expect(roomHolds(row, root, 0, 30)).toBe(true);
    expect(roomHolds(row, root, 3, -30)).toBe(true);
    expect(roomHolds(row, root, 0, 4)).toBe(true);
  });

  it("leaves a sideways drag alone, drift and all", () => {
    const { root, row } = empty();
    // Safari's edge swipe back, a row that swipes, selecting text.
    expect(roomHolds(row, root, 40, 1)).toBe(false);
    expect(roomHolds(row, root, -40, -6)).toBe(false);
    expect(roomHolds(row, root, 5, 4)).toBe(false);
  });

  it("leaves an up-and-down drag to messages that scroll", () => {
    const root = document.createElement("div");
    const log = document.createElement("div");
    log.style.overflowY = "auto";
    Object.defineProperties(log, {
      clientHeight: { value: 300 },
      scrollHeight: { value: 900 },
      scrollTop: { value: 200 },
    });
    const row = document.createElement("p");
    log.append(row);
    root.append(log);
    document.body.append(root);
    expect(roomHolds(row, root, 2, 30)).toBe(false);
  });
});
