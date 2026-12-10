import { describe, expect, it } from "vitest";
import { type Box, GLIDE_STAY, glideAxis, glideIndex } from "./geometry";

/** A row down a list: 28px tall, the full width. */
const row = (top: number, height = 28): Box => ({
  left: 0,
  right: 200,
  top,
  bottom: top + height,
});
/** A tab across a bar: 32px tall. */
const tab = (left: number, width = 60): Box => ({
  left,
  right: left + width,
  top: 0,
  bottom: 32,
});
const at = (y: number, x = 100) => ({ x, y });

describe("glideIndex", () => {
  // Rows 4px apart: 4–32, 36–64, 68–96.
  const rows = [row(4), row(36), row(68)];

  it("picks the row the pointer is in", () => {
    expect(glideIndex(at(10), rows)).toBe(0);
    expect(glideIndex(at(50), rows)).toBe(1);
    expect(glideIndex(at(95), rows)).toBe(2);
  });

  it("gives a gap to the nearer row, split at its middle", () => {
    // The gap between rows 0 and 1 is 32–36.
    expect(glideIndex(at(33), rows)).toBe(0);
    expect(glideIndex(at(35), rows)).toBe(1);
  });

  it("hides before the first row and after the last", () => {
    expect(glideIndex(at(2), rows)).toBe(-1);
    expect(glideIndex(at(99), rows)).toBe(-1);
  });

  it("stays on the last item over a group's label, and in the gap that holds one", () => {
    // Two groups: rows 4–32 and 36–64, a label 72–96, rows 100–128.
    const grouped = [row(4), row(36), row(100)];
    const label = row(72, 24);
    expect(glideIndex(at(80), grouped, [label])).toBe(GLIDE_STAY);
    // The space between the row above and the label, and below it.
    expect(glideIndex(at(66), grouped, [label])).toBe(GLIDE_STAY);
    expect(glideIndex(at(98), grouped, [label])).toBe(GLIDE_STAY);
    // A gap with nothing in it still splits.
    expect(glideIndex(at(33), grouped, [label])).toBe(0);
  });

  it("stays over a separator between two rows", () => {
    const items = [row(4), row(41)];
    const separator = row(36, 1);
    expect(glideIndex(at(36.5), items, [separator])).toBe(GLIDE_STAY);
    expect(glideIndex(at(34), items, [separator])).toBe(GLIDE_STAY);
  });

  it("runs across for a horizontal group, by x alone", () => {
    // Tabs 0–60, 64–124, 128–188.
    const tabs = [tab(0), tab(64), tab(128)];
    expect(glideAxis(tabs)).toBe("x");
    expect(glideIndex({ x: 30, y: 16 }, tabs)).toBe(0);
    expect(glideIndex({ x: 61, y: 16 }, tabs)).toBe(0);
    expect(glideIndex({ x: 63, y: 16 }, tabs)).toBe(1);
    expect(glideIndex({ x: 150, y: 16 }, tabs)).toBe(2);
    // y never decides across: the pointer is in the bar already.
    expect(glideIndex({ x: 150, y: 40 }, tabs)).toBe(2);
    expect(glideIndex({ x: 190, y: 16 }, tabs)).toBe(-1);
  });

  it("goes by the order drawn, whatever order the items come in", () => {
    expect(glideIndex(at(50), [row(68), row(4), row(36)])).toBe(2);
  });
});

describe("glideAxis", () => {
  it("runs down a list and across a bar", () => {
    expect(glideAxis([row(0), row(32)])).toBe("y");
    expect(glideAxis([tab(0), tab(64)])).toBe("x");
    expect(glideAxis([row(0)])).toBe("y");
  });
});
