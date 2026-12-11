import { describe, expect, it } from "vitest";
import { codeLines, kindWord } from "./entries";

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
    expect(codeLines("CMSC351", null)).toEqual({
      lines: ["CMSC351"],
      small: false,
    });
    expect(codeLines("CMSC351", 44)).toEqual({
      lines: ["CMSC351"],
      small: false,
    });
  });

  // Review round 10: a three-way split at 768px read "CM$ 33(", the parts
  // cut by the block's edge.
  it("gives way in whole parts: department over number, then the number, then smaller", () => {
    expect(codeLines("CMSC351", 26)).toEqual({
      lines: ["CMSC", "351"],
      small: false,
    });
    expect(codeLines("CMSC351", 20)).toEqual({ lines: ["351"], small: false });
    // The 17px a three-way split at 768px leaves inside its padding.
    expect(codeLines("CMSC330", 17)).toEqual({ lines: ["330"], small: true });
    expect(codeLines("CMSC250H", 20)).toEqual({ lines: ["250H"], small: true });
    expect(codeLines("CMSC351", 10)).toEqual({ lines: [], small: false });
  });

  it("never gives a part wider than its room", () => {
    for (let room = 0; room < 60; room++)
      for (const line of codeLines("ENGL101", room).lines)
        expect(line.length * 4.8).toBeLessThanOrEqual(room);
  });
});
