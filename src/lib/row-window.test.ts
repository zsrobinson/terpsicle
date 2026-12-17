import { describe, expect, it } from "vitest";
import { rowsInView, rowTops } from "./row-window";

describe("rowTops", () => {
  it("puts each row under the last, a gap apart, and ends with the list's height", () => {
    expect(rowTops([72, 92, 72], 4)).toEqual([0, 76, 172, 248]);
    expect(rowTops([], 4)).toEqual([0]);
  });
});

describe("rowsInView", () => {
  const tops = rowTops([72, 92, 72, 112, 72, 72], 4);
  it("draws the rows reaching into the view, and the overscan each side", () => {
    // 0, 76, 172, 248, 364, 440, end 516.
    expect(rowsInView(tops, 0, 100, 0)).toEqual([0, 2]);
    expect(rowsInView(tops, 180, 100, 0)).toEqual([2, 4]);
    expect(rowsInView(tops, 180, 100, 1)).toEqual([1, 5]);
    expect(rowsInView(tops, 400, 1000, 6)).toEqual([0, 6]);
  });
  it("draws nothing for no rows", () => {
    expect(rowsInView(rowTops([], 4), 0, 800, 6)).toEqual([0, 0]);
  });
});
