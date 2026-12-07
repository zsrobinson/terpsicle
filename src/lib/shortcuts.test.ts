import { fireEvent, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  isTypingTarget,
  matches,
  SEARCH_KEY,
  searchKeyWords,
  useSearchKey,
} from "./shortcuts";

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

describe("isTypingTarget", () => {
  it("is true for text fields", () => {
    expect(isTypingTarget(el("input"))).toBe(true);
    expect(isTypingTarget(el("input", { type: "search" }))).toBe(true);
    expect(isTypingTarget(el("textarea"))).toBe(true);
    expect(isTypingTarget(el("select"))).toBe(true);
    const editable = el("div");
    editable.contentEditable = "true";
    document.body.append(editable);
    expect(isTypingTarget(editable)).toBe(true);
    editable.remove();
  });

  it("is false for buttons, checkboxes and the page", () => {
    expect(isTypingTarget(el("button"))).toBe(false);
    expect(isTypingTarget(el("input", { type: "checkbox" }))).toBe(false);
    expect(isTypingTarget(document.body)).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});

describe("matches", () => {
  const key = (init: KeyboardEventInit) => new KeyboardEvent("keydown", init);

  it("matches plain keys only without modifiers", () => {
    expect(matches(key({ key: "3" }), { key: "3" })).toBe(true);
    expect(matches(key({ key: "3", ctrlKey: true }), { key: "3" })).toBe(false);
    expect(matches(key({ key: "3", altKey: true }), { key: "3" })).toBe(false);
  });

  it("tells undo from redo", () => {
    // Tests run off-Apple, so the mod key is Ctrl.
    const undo = { key: "z", mod: true, shift: false };
    const redo = { key: "z", mod: true, shift: true };
    const ctrlZ = key({ key: "z", ctrlKey: true });
    const ctrlShiftZ = key({ key: "Z", ctrlKey: true, shiftKey: true });
    expect(matches(ctrlZ, undo)).toBe(true);
    expect(matches(ctrlZ, redo)).toBe(false);
    expect(matches(ctrlShiftZ, redo)).toBe(true);
    expect(matches(ctrlShiftZ, undo)).toBe(false);
  });
});

describe("the search key", () => {
  const ctrlK = (init: KeyboardEventInit = {}) =>
    new KeyboardEvent("keydown", { key: "k", ctrlKey: true, ...init });

  it("is ⌘K, read Ctrl+K off a Mac", () => {
    // Tests run off-Apple, so the mod key is Ctrl.
    expect(matches(ctrlK(), SEARCH_KEY)).toBe(true);
    expect(matches(ctrlK({ key: "K", shiftKey: true }), SEARCH_KEY)).toBe(
      false,
    );
    expect(
      matches(new KeyboardEvent("keydown", { key: "k" }), SEARCH_KEY),
    ).toBe(false);
    expect(searchKeyWords()).toBe("Ctrl+K");
  });

  it("reaches the product's search from a text field too, and stops there", () => {
    const focus = vi.fn(() => true);
    renderHook(() => useSearchKey(focus));
    const field = document.createElement("input");
    document.body.append(field);
    const event = ctrlK({ bubbles: true, cancelable: true });
    field.dispatchEvent(event);
    expect(focus).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
    field.remove();
  });

  it("lets the key through where the product doesn't act", () => {
    renderHook(() => useSearchKey(() => false));
    const event = ctrlK({ cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it("does nothing while switched off", () => {
    const focus = vi.fn(() => true);
    renderHook(() => useSearchKey(focus, false));
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(focus).not.toHaveBeenCalled();
  });
});
