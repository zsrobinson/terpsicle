import { afterEach, expect, it } from "vitest";
import { installPressState } from "./press-state";

afterEach(() => {
  document.body.replaceChildren();
});

function selectStartOn(target: Node): Event {
  const event = new Event("selectstart", { bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

it("selects no text under a finger that's moving a drawer, and leaves it alone otherwise", () => {
  installPressState();
  const drawer = document.createElement("div");
  const label = document.createElement("span");
  const text = document.createTextNode("CMSC131");
  label.append(text);
  drawer.append(label);
  document.body.append(drawer);

  expect(selectStartOn(text).defaultPrevented).toBe(false);
  drawer.setAttribute("data-swiping", "");
  // A selection starts on a text node as well as on an element.
  expect(selectStartOn(text).defaultPrevented).toBe(true);
  expect(selectStartOn(label).defaultPrevented).toBe(true);
  expect(selectStartOn(document.body).defaultPrevented).toBe(false);
});

it("leaves a field's text alone in a drawer that's swiping: a long press or a tap there is one", () => {
  installPressState();
  const drawer = document.createElement("div");
  drawer.setAttribute("data-swiping", "");
  const search = document.createElement("input");
  search.value = "CMSC131";
  const notes = document.createElement("textarea");
  const editable = document.createElement("div");
  editable.contentEditable = "true";
  const text = document.createTextNode("Office hours");
  editable.append(text);
  drawer.append(search, notes, editable);
  document.body.append(drawer);

  expect(selectStartOn(search).defaultPrevented).toBe(false);
  expect(selectStartOn(notes).defaultPrevented).toBe(false);
  expect(selectStartOn(text).defaultPrevented).toBe(false);
});
