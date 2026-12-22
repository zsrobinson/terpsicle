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
