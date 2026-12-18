import { describe, expect, it } from "vitest";
import { slotAt, slotShift, slotWhileDragging } from "./drop-slot";

const list = { columns: 1, stepX: 300, stepY: 36 };
const pair = { columns: 2, stepX: 300, stepY: 36 };

describe("slotAt", () => {
  it("is the row the pointer is over, and the end past the last one", () => {
    expect(slotAt({ x: 10, y: -5 }, list, 3)).toBe(0);
    expect(slotAt({ x: 10, y: 35 }, list, 3)).toBe(0);
    expect(slotAt({ x: 10, y: 36 }, list, 3)).toBe(1);
    expect(slotAt({ x: 10, y: 400 }, list, 3)).toBe(3);
    expect(slotAt({ x: 10, y: 10 }, list, 0)).toBe(0);
  });

  it("counts across a list two to a line", () => {
    expect(slotAt({ x: 310, y: 10 }, pair, 5)).toBe(1);
    expect(slotAt({ x: 10, y: 40 }, pair, 5)).toBe(2);
    expect(slotAt({ x: 900, y: 40 }, pair, 5)).toBe(3);
  });
});

describe("slotWhileDragging", () => {
  const shown = (count: number, at: number, source: number | null) =>
    Array.from({ length: count }, (_, i) => slotWhileDragging(i, at, source));

  it("opens the slot a course from another semester would take", () => {
    expect(shown(3, 1, null)).toEqual([0, 2, 3]);
    expect(shown(3, 3, null)).toEqual([0, 1, 2]);
  });

  it("closes the gap a course leaves in its own semester", () => {
    expect(shown(4, 0, 2)).toEqual([1, 2, 0, 3]);
    expect(shown(4, 3, 0)).toEqual([3, 0, 1, 2]);
    expect(shown(4, 2, 2)).toEqual([0, 1, 2, 3]);
  });
});

describe("slotShift", () => {
  it("goes down a list, and across then down a pair", () => {
    expect(slotShift(1, 2, list)).toEqual({ x: 0, y: 36 });
    expect(slotShift(0, 1, pair)).toEqual({ x: 300, y: 0 });
    expect(slotShift(1, 2, pair)).toEqual({ x: -300, y: 36 });
  });
});
