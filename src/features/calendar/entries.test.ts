import { describe, expect, it } from "vitest";
import { blockRows, codeLines, kindWord, wholeLines } from "./entries";

describe("kindWord", () => {
  it("says the whole word where a block has room for it", () => {
    expect(kindWord("discussion", "CMSC131", null)).toBe("discussion");
    expect(kindWord("discussion", "CMSC131", 180)).toBe("discussion");
  });

  it("shortens it on a narrow day, and drops it before cutting it", () => {
    // Two classes side by side: the code and "dis" fit, "discussion" doesn't.
    expect(kindWord("discussion", "CMSC131", 90)).toBe("dis");
    expect(kindWord("lab", "CHEM135", 90)).toBe("lab");
    // A phone's day has room for the code alone: no "d…".
    expect(kindWord("discussion", "CMSC131", 64)).toBeNull();
  });
});

describe("codeLines", () => {
  it("keeps the code on one line where it fits", () => {
    expect(codeLines("CMSC351", null)).toEqual(["CMSC351"]);
    expect(codeLines("CMSC351", 44)).toEqual(["CMSC351"]);
  });

  // Review round 10: a three-way split at 768px read "CM$ 33(", the parts
  // cut by the block's edge.
  it("gives way in whole parts: department over number, then the number, then nothing", () => {
    expect(codeLines("CMSC351", 26)).toEqual(["CMSC", "351"]);
    expect(codeLines("CMSC351", 20)).toEqual(["351"]);
    // The 17px a three-way split at 768px leaves inside its padding: no
    // words, never smaller ones (10px is the floor).
    expect(codeLines("CMSC330", 17)).toEqual([]);
    expect(codeLines("CMSC250H", 20)).toEqual([]);
  });

  it("never gives a part wider than its room", () => {
    for (let room = 0; room < 60; room++)
      for (const line of codeLines("ENGL101", room))
        expect(line.length * 6.2).toBeLessThanOrEqual(room);
  });
});

// A block shows only whole lines (docs/RULES.md, T8; owner, round 11):
// "CMSC" / "330" over a time line cut in half, "MATH" / "240" / "0221"
// over a fourth line's letter tops. Lines go by the block's height as well
// as its width: one that doesn't fit whole isn't drawn.
describe("whole lines in a block", () => {
  const LINE = 13; // text-2xs's line at 16px

  it("counts the lines a block holds inside its border and padding", () => {
    // A 50-minute class in a 3-way split at 1280: 49px tall, 1px border.
    // 47px drawn, 37px inside: two lines, not three.
    expect(blockRows(49, 1, LINE)).toBe(2);
    expect(blockRows(51, 1, LINE)).toBe(3);
    // A ghost's 1.5px border.
    expect(blockRows(51, 1.5, LINE)).toBe(2);
    // Half a pixel short still counts the line whole (layout rounding).
    expect(blockRows(48.6, 1, LINE)).toBe(2);
    expect(blockRows(10, 1, LINE)).toBe(0);
    expect(blockRows(0, 1, LINE)).toBe(0);
    // Larger text, fewer lines.
    expect(blockRows(49, 1, 26)).toBe(1);
  });

  it("keeps the code to the lines there are", () => {
    // Too narrow for "CMSC330" on one line.
    expect(codeLines("CMSC330", 30, 2)).toEqual(["CMSC", "330"]);
    // One line's height: the number alone, never "CMSC" without it.
    expect(codeLines("CMSC330", 30, 1)).toEqual(["330"]);
    expect(codeLines("CMSC330", 30, 0)).toEqual([]);
    expect(codeLines("CMSC330", null, 1)).toEqual(["CMSC330"]);
  });

  it("drops the lower lines whole, in order, and skips empty ones", () => {
    expect(wholeLines(["9am", "IRB 0324"], 1)).toEqual(["9am", null]);
    expect(wholeLines([null, "Ting Jiang", "Full"], 1)).toEqual([
      null,
      "Ting Jiang",
      null,
    ]);
    expect(wholeLines(["0221", "Ting Jiang", "Full"], 0)).toEqual([
      null,
      null,
      null,
    ]);
    expect(wholeLines(["a", "b"], 5)).toEqual(["a", "b"]);
  });
});
