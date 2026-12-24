import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { keepPressAcrossTakeover } from "./keep-press";

const clicked = vi.fn((e: Event) => e.preventDefault());

/** A page with one link: the Worker's (`drawn`), or its own. */
function show(href: string, drawn: boolean): Element {
  document.body.innerHTML = `<main><div ${drawn ? "data-first-visit" : ""}><a href="${href}"><span>Go</span></a></div></main>`;
  const link = document.querySelector("span");
  if (!link) throw new Error("No link");
  return link;
}

function pointer(type: string, on: Element, init: PointerEventInit = {}) {
  on.dispatchEvent(
    new PointerEvent(type, { bubbles: true, pointerType: "mouse", ...init }),
  );
}

describe("a press that outlasts the Worker's page", () => {
  beforeEach(() => {
    clicked.mockClear();
    document.addEventListener("click", clicked);
    keepPressAcrossTakeover();
  });
  afterEach(() => {
    document.removeEventListener("click", clicked);
    // Off the drawn page: the listeners go.
    pointer("pointerdown", show("/", false));
  });

  it("follows the link it was let go on, when it's the same one", () => {
    pointer("pointerdown", show("/signin", true));
    pointer("pointerup", show("/signin", false));
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it("leaves every other press to the browser", () => {
    const link = show("/signin", true);
    pointer("pointerdown", link);
    pointer("pointerup", link);
    pointer("pointerdown", show("/signin", true));
    pointer("pointerup", show("/privacy", false));
    for (const init of [{ pointerType: "touch" }, { metaKey: true }]) {
      pointer("pointerdown", show("/signin", true), init);
      pointer("pointerup", show("/signin", false), init);
    }
    expect(clicked).not.toHaveBeenCalled();
  });
});
