import { fireEvent, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  isTypingTarget,
  matches,
  SEARCH_KEY,
  searchKeyWords,
  useSearchKey,
  useShortcut,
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

describe("a layout with no Latin letters", () => {
  const key = (init: KeyboardEventInit) => new KeyboardEvent("keydown", init);
  const undo = { key: "z", mod: true, shift: false };

  it("finds a ⌘ shortcut by the key's place", () => {
    expect(matches(key({ key: "я", code: "KeyZ", ctrlKey: true }), undo)).toBe(
      true,
    );
    expect(
      matches(key({ key: "л", code: "KeyK", ctrlKey: true }), SEARCH_KEY),
    ).toBe(true);
    expect(matches(key({ key: "л", code: "KeyK", ctrlKey: true }), undo)).toBe(
      false,
    );
  });

  it("goes by the letter wherever there is one", () => {
    // Dvorak: the key in QWERTY's Z types ";", and its Z is by Slash.
    expect(matches(key({ key: ";", code: "KeyZ", ctrlKey: true }), undo)).toBe(
      false,
    );
    expect(matches(key({ key: "z", code: "Slash", ctrlKey: true }), undo)).toBe(
      true,
    );
    // A letter alone is what it types.
    expect(matches(key({ key: "й", code: "KeyQ" }), { key: "q" })).toBe(false);
  });
});

describe("behind an open dialog", () => {
  const modal = (html: string) => {
    const root = document.createElement("div");
    root.innerHTML = html;
    document.body.append(root);
    return root;
  };

  it.each([
    [
      "a dialog",
      '<div data-slot="dialog-content" data-open=""><button>Done</button></div>',
    ],
    [
      "a sheet",
      '<div data-sheet-viewport=""><div data-slot="action-sheet" data-open=""><button>Done</button></div></div>',
    ],
  ])("the page's shortcuts wait for %s to close", (_name, html) => {
    const act = vi.fn(() => true);
    renderHook(() => useShortcut([{ key: "3" }, SEARCH_KEY], act));
    const root = modal(html);
    const button = root.querySelector("button") as HTMLButtonElement;
    fireEvent.keyDown(button, { key: "3" });
    fireEvent.keyDown(button, { key: "k", ctrlKey: true });
    expect(act).not.toHaveBeenCalled();
    root.remove();
    fireEvent.keyDown(document.body, { key: "3" });
    expect(act).toHaveBeenCalledTimes(1);
  });

  it("the list's own key still works", () => {
    const act = vi.fn(() => true);
    renderHook(() => useShortcut({ key: "?", overDialogs: true }, act));
    const root = modal('<div data-slot="dialog-content" data-open=""></div>');
    fireEvent.keyDown(document.body, { key: "?" });
    expect(act).toHaveBeenCalledTimes(1);
    root.remove();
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
