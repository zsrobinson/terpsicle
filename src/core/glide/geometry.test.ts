import { describe, expect, it } from "vitest";
import { glideFrom, nearBox } from "./geometry";

const row = (y: number) => ({ x: 8, y, width: 300, height: 40 });

describe("glideFrom", () => {
  it("starts where the fill is, between neighbours", () => {
    expect(glideFrom(row(0), row(40))).toEqual(row(0));
    // Part way through a slide already.
    expect(glideFrom(row(22), row(80))).toEqual({ ...row(32) });
  });

  it("starts one row away when the pointer skipped several", () => {
    expect(glideFrom(row(0), row(400))).toEqual(row(352));
    expect(glideFrom(row(400), row(0))).toEqual(row(48));
  });

  it("keeps the fill's own size to grow or shrink from", () => {
    const from = glideFrom({ x: 0, y: 0, width: 60, height: 28 }, row(0));
    expect(from).toMatchObject({ width: 60, height: 28 });
  });
});

describe("nearBox", () => {
  const box = { left: 0, top: 0, right: 100, bottom: 28 };
  it("holds through a list's gap, and no further", () => {
    expect(nearBox(50, 32, box, 8)).toBe(true);
    expect(nearBox(50, 40, box, 8)).toBe(false);
    expect(nearBox(120, 10, box, 8)).toBe(false);
  });
});
