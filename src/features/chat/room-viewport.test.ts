import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useRoomViewport } from "./room-viewport";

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
});
