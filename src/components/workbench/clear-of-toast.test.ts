import { describe, expect, it } from "vitest";
import { pinnedTop, scrollClear } from "./clear-of-toast";

describe("scrollClear", () => {
  const area = { top: 400, bottom: 614 };

  it("moves nothing for a row that's clear of the toast", () => {
    expect(scrollClear({ top: 450, bottom: 540 }, area, 66)).toBe(0);
  });

  it("brings a row under the toast's edge just over it", () => {
    expect(scrollClear({ top: 500, bottom: 580 }, area, 66)).toBe(32);
  });

  it("leaves a row that was out of sight out of sight", () => {
    expect(scrollClear({ top: 700, bottom: 780 }, area, 66)).toBe(0);
  });

  it("never takes a tall row's top away to show its end", () => {
    expect(scrollClear({ top: 410, bottom: 800 }, area, 66)).toBe(10);
    // Its first line under the header already: that comes back.
    expect(scrollClear({ top: 380, bottom: 800 }, area, 66)).toBe(-20);
  });
});

describe("pinnedTop", () => {
  it("is under the section's bar and the row's own group, and no other", () => {
    document.body.innerHTML = `
      <div id="list">
        <section>
          <div data-h="48" style="position: sticky; top: 0px"></div>
          <div>
            <div data-h="30" style="position: sticky; top: 48px"></div>
            <p id="row"></p>
          </div>
          <div>
            <div data-h="90" style="position: sticky; top: 48px"></div>
            <p id="other"></p>
          </div>
        </section>
        <p id="outside"></p>
      </div>`;
    for (const el of document.querySelectorAll<HTMLElement>("[data-h]"))
      Object.defineProperty(el, "offsetHeight", {
        value: Number(el.dataset.h),
      });
    const find = (id: string) => {
      const el = document.getElementById(id);
      if (!el) throw new Error(id);
      return el;
    };
    const list = find("list");
    list.getBoundingClientRect = () => new DOMRect(0, 400, 390, 214);
    expect(pinnedTop(list, find("row"))).toBe(478);
    expect(pinnedTop(list, find("other"))).toBe(538);
    expect(pinnedTop(list, find("outside"))).toBe(400);
  });
});
