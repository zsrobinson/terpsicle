import { describe, expect, it } from "vitest";
import { scrollClear } from "./clear-of-toast";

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
    expect(scrollClear({ top: 380, bottom: 800 }, area, 66)).toBe(0);
  });
});
