import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useToastsAboveHint } from "./toasts-above-hint";

const lift = () =>
  document.documentElement.style.getPropertyValue("--toast-over-hint");

/** A hint whose top is `top` px down the window (768px tall in jsdom). */
function aHint(top: number) {
  const hint = document.createElement("div");
  let at = top;
  hint.getBoundingClientRect = () => new DOMRect(0, at, 300, 34);
  document.body.append(hint);
  const moveTo = (y: number) => {
    at = y;
  };
  return { hint, moveTo };
}

/** As sonner draws it: a list that's there only while a toast is. */
function aToast() {
  const list = document.createElement("ol");
  list.setAttribute("data-sonner-toaster", "");
  document.body.append(list);
  return list;
}

afterEach(() => {
  document.body.replaceChildren();
  document.documentElement.removeAttribute("style");
});

describe("toasts above the canvas's hint", () => {
  it("rest 8px over it, wherever a strip or a drawer puts it", () => {
    const { hint, moveTo } = aHint(700);
    const { rerender, unmount } = renderHook(
      ({ raised }) => useToastsAboveHint(hint, raised),
      { initialProps: { raised: 0 } },
    );
    expect(lift()).toBe(`${window.innerHeight - 700 + 8}px`);
    moveTo(400);
    rerender({ raised: 300 });
    expect(lift()).toBe(`${window.innerHeight - 400 + 8}px`);
    unmount();
    expect(lift()).toBe("");
  });

  it("hold their place when the hint leaves first, until they're gone", async () => {
    const { hint } = aHint(700);
    const { unmount } = renderHook(() => useToastsAboveHint(hint, 0));
    const held = lift();
    const toast = aToast();
    unmount();
    expect(lift()).toBe(held);
    toast.remove();
    await vi.waitFor(() => expect(lift()).toBe(""));
  });

  it("go over the next hint when one comes back while they're up", async () => {
    const first = aHint(700);
    const one = renderHook(() => useToastsAboveHint(first.hint, 0));
    const toast = aToast();
    one.unmount();
    const next = aHint(500);
    renderHook(() => useToastsAboveHint(next.hint, 0));
    toast.remove();
    await new Promise((done) => setTimeout(done, 0));
    expect(lift()).toBe(`${window.innerHeight - 500 + 8}px`);
  });
});
