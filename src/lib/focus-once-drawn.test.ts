import { fireEvent, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { focusMovedRow, focusPastRow } from "./focus-once-drawn";

/** Three rows with their ⋯, and what adds one. */
function aList() {
  const [first, middle, last, add] = ["row:1", "row:2", "row:3", ""].map(
    (id) => {
      const button = document.createElement("button");
      if (id) button.dataset.rowOf = id;
      document.body.append(button);
      return button;
    },
  );
  if (!first || !middle || !last || !add) throw new Error("no rows");
  return { first, middle, last, add };
}

const focus = vi.spyOn(HTMLElement.prototype, "focus");

beforeEach(() => {
  focus.mockClear();
  fireEvent.keyDown(document.body, { key: "Enter" });
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

it("brings the row it goes to into view for the keyboard, with its ring", async () => {
  const { middle, last } = aList();
  focusPastRow("row:2", () => null);
  middle.remove();
  await waitFor(() => expect(last).toHaveFocus());
  expect(focus).toHaveBeenCalledWith();
});

it("neither scrolls nor draws a ring after a pointer", async () => {
  const { middle } = aList();
  fireEvent.pointerDown(middle, { pointerType: "mouse" });
  focusMovedRow("row:2");
  await waitFor(() => expect(middle).toHaveFocus());
  for (const call of focus.mock.calls)
    expect(call).toEqual([{ preventScroll: true, focusVisible: false }]);
});

it("lets go once you've pressed something else", async () => {
  const { first, middle } = aList();
  focusMovedRow("row:2");
  await waitFor(() => expect(middle).toHaveFocus());
  fireEvent.keyDown(middle, { key: "Tab" });
  first.focus();
  await new Promise((done) => setTimeout(done, 150));
  expect(first).toHaveFocus();
});

it("leaves focus on a toast's Undo, moved there without a press", async () => {
  const { middle } = aList();
  const toaster = document.createElement("ol");
  toaster.dataset.sonnerToaster = "";
  const undo = document.createElement("button");
  toaster.append(undo);
  document.body.append(toaster);
  // As soon as the row has it, while the focus sent there may come again.
  middle.addEventListener("focus", () => queueMicrotask(() => undo.focus()), {
    once: true,
  });
  focusMovedRow("row:2");
  await waitFor(() => expect(undo).toHaveFocus());
  await new Promise((done) => setTimeout(done, 150));
  expect(undo).toHaveFocus();
});

it("goes to what adds a row once none is left, but for a pointer", async () => {
  const { first, middle, last, add } = aList();
  middle.remove();
  last.remove();
  focusPastRow("row:1", () => add);
  first.remove();
  await waitFor(() => expect(add).toHaveFocus());

  add.blur();
  const again = aList();
  again.middle.remove();
  again.last.remove();
  fireEvent.pointerDown(again.first, { pointerType: "touch" });
  const otherwise = vi.fn(() => again.add);
  focusPastRow("row:1", otherwise);
  again.first.remove();
  // A field that opens a form as it's focused would open under a mouse.
  await new Promise((done) => setTimeout(done, 100));
  expect(otherwise).not.toHaveBeenCalled();
  expect(again.add).not.toHaveFocus();
});

it("works where the browser has no checkVisibility, past what isn't drawn", async () => {
  const { middle, last } = aList();
  const hidden = document.createElement("button");
  hidden.dataset.rowOf = "row:3";
  hidden.getClientRects = () => [] as unknown as DOMRectList;
  document.body.append(hidden);
  const { checkVisibility } = Element.prototype;
  // Safari before 17.4.
  Reflect.deleteProperty(Element.prototype, "checkVisibility");
  try {
    expect(() => focusPastRow("row:2", () => null)).not.toThrow();
    middle.remove();
    await waitFor(() => expect(last).toHaveFocus());
  } finally {
    Element.prototype.checkVisibility = checkVisibility;
  }
});

it("never stops the action it's called before, whatever it throws", () => {
  const broken = vi.spyOn(document, "querySelectorAll");
  broken.mockImplementation(() => {
    throw new Error("broken");
  });
  try {
    expect(() => focusPastRow("row:2", () => null)).not.toThrow();
    expect(() => focusMovedRow("row:2")).not.toThrow();
  } finally {
    broken.mockRestore();
  }
});
