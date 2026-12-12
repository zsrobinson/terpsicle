import { describe, expect, it } from "vitest";
import { meetingKindWords } from "~/features/course-details/words";
import {
  blockRows,
  codeLines,
  fitsPlace,
  kindWord,
  moreLines,
  wholeLines,
} from "./entries";

describe("kindWord", () => {
  it("says the whole word where a block has room for it", () => {
    expect(kindWord("discussion", "CMSC131", null)).toBe("Discussion");
    expect(kindWord("discussion", "CMSC131", 180)).toBe("Discussion");
  });

  it("shortens it on a narrow day, and drops it before cutting it", () => {
    // Two classes side by side: the code and "Dis" fit, "Discussion" doesn't.
    expect(kindWord("discussion", "CMSC131", 90)).toBe("Dis");
    expect(kindWord("lab", "CHEM135", 90)).toBe("Lab");
    // A phone's day has room for the code alone: no "d…".
    expect(kindWord("discussion", "CMSC131", 64)).toBeNull();
  });

  it("spells each kind as course details does: one spelling everywhere", () => {
    // It was "discussion" and "dis" here, "Dis" in course details and on
    // the landing (review round 12). The landing's side is story.test.tsx.
    for (const kind of ["discussion", "lab"] as const) {
      expect(kindWord(kind, "CMSC131", null)).toBe(meetingKindWords(kind).long);
      expect(kindWord(kind, "CMSC131", 90)).toBe(meetingKindWords(kind).short);
    }
  });
});

describe("codeLines", () => {
  it("keeps the code on one line where it fits", () => {
    expect(codeLines("CMSC351", null)).toEqual(["CMSC351"]);
    expect(codeLines("CMSC351", 44)).toEqual(["CMSC351"]);
  });

  // Review round 10: a three-way split at 768px read "CM$ 33(", the parts
  // cut by the block's edge.
  it("gives way in whole parts: department over number, then nothing", () => {
    expect(codeLines("CMSC351", 26)).toEqual(["CMSC", "351"]);
    // Room for "351" but not "CMSC": nothing, never the number alone
    // (review round 12: "351", "400", "240" at 320px).
    expect(codeLines("CMSC351", 20)).toEqual([]);
    // The 17px a three-way split at 768px leaves inside its padding: no
    // words, never smaller ones (10px is the floor).
    expect(codeLines("CMSC330", 17)).toEqual([]);
    expect(codeLines("CMSC250H", 20)).toEqual([]);
  });

  it("never gives the number alone, at any room or height", () => {
    for (const code of ["CMSC351", "MATH240", "CMSC250H", "ENGL101"])
      for (let room = 0; room < 80; room++)
        for (const rows of [0, 1, 2, 3]) {
          const lines = codeLines(code, room, rows);
          // The whole code, on one line or two, or nothing.
          if (lines.length > 0) expect(lines.join("")).toBe(code);
        }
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
    // One line's height: nothing, never "CMSC" or "330" alone (review
    // round 12).
    expect(codeLines("CMSC330", 30, 1)).toEqual([]);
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

describe("fitsPlace", () => {
  // A place is whole or not drawn (docs/RULES.md, T8; review round 13:
  // "SYM 02…" in HIST200's 768px block). "SYM 0215" draws 45.7px.
  it("fits a place only in room for all of it", () => {
    expect(fitsPlace("SYM 0215", 56)).toBe(true);
    expect(fitsPlace("SYM 0215", 45)).toBe(false);
    expect(fitsPlace("SYM 0215", null)).toBe(true);
    // Never less than it draws, here or where text draws wider: "MTH
    // 0303" is 48.75px in one browser and 51 in another.
    expect(fitsPlace("ESJ 0202", 46)).toBe(false);
    expect(fitsPlace("MTH 0303", 51)).toBe(false);
  });
});

// Review round 14: bare "2" and "3" blocks at 768px. A day too narrow for
// two lanes merges as 390's do, naming its first class: "CMSC351 +2".
describe("moreLines", () => {
  it("names the first class and counts the rest, in whole parts", () => {
    expect(moreLines("STAT400", 3, 64, 2, false)).toEqual({
      spacer: false,
      lines: ["STAT400 +2"],
    });
    expect(moreLines("STAT400", 3, 46, 2, false)).toEqual({
      spacer: false,
      lines: ["STAT400", "+2"],
    });
    expect(moreLines("STAT400", 3, 40, 2, false)).toEqual({
      spacer: false,
      lines: ["STAT", "400 +2"],
    });
    expect(moreLines("STAT400", 3, 26, 3, false)).toEqual({
      spacer: false,
      lines: ["STAT", "400", "+2"],
    });
  });

  it("keeps its first line clear of a walk's badge", () => {
    // 54px: "STAT" (25px) and the badge's 21 share the first line.
    expect(moreLines("STAT400", 3, 54, 2, true)).toEqual({
      spacer: false,
      lines: ["STAT", "400 +2"],
    });
    // Too narrow beside it: a row under it.
    expect(moreLines("STAT400", 3, 40, 3, true)).toEqual({
      spacer: true,
      lines: ["STAT", "400 +2"],
    });
  });

  it("counts them where no name fits, and never says a bare number", () => {
    expect(moreLines("STAT400", 3, 20, 1, false).lines).toEqual(["+3"]);
    expect(moreLines(null, 2, 30, 4, false).lines).toEqual(["+2"]);
    // Under a section, with no line's room: nothing.
    expect(moreLines("STAT400", 3, 58, 0, false).lines).toEqual([]);
    for (const room of [10, 20, 30, 40, 50, 60, 80])
      for (const rows of [1, 2, 3])
        for (const line of moreLines("CMSC351", 3, room, rows, true).lines)
          expect(line).not.toMatch(/^\d+$/);
  });
});
