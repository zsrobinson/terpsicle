import { describe, expect, it } from "vitest";
import { meetingKindWords } from "~/features/course-details/words";
import {
  blockFit,
  codeLines,
  fitBadge,
  fitsPlace,
  kindPlace,
  moreLines,
  rowsAboveBadge,
  wholeLines,
} from "./entries";

// Owner, review round 15: "'Dis': no cut words anywhere". A class's kind
// is its whole word, beside its code, else on the line under it, else
// only in its label and tooltip.
describe("kindPlace", () => {
  it("says the whole word beside the code where both fit one line", () => {
    expect(
      kindPlace("discussion", ["CMSC131"], "CMSC131", null, 3, 14),
    ).toEqual({ word: "Discussion", at: "beside" });
    expect(kindPlace("discussion", ["CMSC131"], "CMSC131", 180, 3, 14)).toEqual(
      { word: "Discussion", at: "beside" },
    );
  });

  it("puts it on its own line under the code where they don't share one", () => {
    // Two classes side by side at 1280: "CMSC131" and its word don't fit.
    expect(kindPlace("discussion", ["CMSC131"], "CMSC131", 90, 3, 14)).toEqual({
      word: "Discussion",
      at: "below",
    });
    expect(kindPlace("lab", ["CHEM", "135"], "CHEM135", 40, 4, 4)).toEqual({
      word: "Lab",
      at: "below",
    });
  });

  it("drops it whole, never a piece of it, with no line or room for it", () => {
    // One line: the code alone.
    expect(
      kindPlace("discussion", ["CMSC131"], "CMSC131", 90, 1, 14),
    ).toBeNull();
    // A lane narrower than the word.
    expect(
      kindPlace("discussion", ["CMSC", "131"], "CMSC131", 40, 5, 4),
    ).toBeNull();
    // No code drawn: no kind either.
    expect(kindPlace("lab", [], "CHEM135", 200, 0, 14)).toBeNull();
  });

  it("spells each kind as course details does, and only whole", () => {
    for (const kind of ["discussion", "lab"] as const)
      for (const width of [null, 30, 40, 60, 90, 120, 200])
        for (const rows of [1, 2, 3, 4]) {
          const placed = kindPlace(
            kind,
            ["CMSC131"],
            "CMSC131",
            width,
            rows,
            14,
          );
          if (placed) expect(placed.word).toBe(meetingKindWords(kind).long);
        }
  });
});

describe("codeLines", () => {
  it("keeps the code on one line where it fits", () => {
    expect(codeLines("CMSC351", null)).toEqual(["CMSC351"]);
    expect(codeLines("CMSC351", 52)).toEqual(["CMSC351"]);
  });

  // Review round 10: a three-way split at 768px read "CM$ 33(", the parts
  // cut by the block's edge.
  it("gives way in whole parts: department over number, then nothing", () => {
    expect(codeLines("CMSC351", 30)).toEqual(["CMSC", "351"]);
    // Room for "351" but not "CMSC": nothing, never the number alone
    // (review round 12: "351", "400", "240" at 320px).
    expect(codeLines("CMSC351", 24)).toEqual([]);
    // The 17px a three-way split at 768px leaves inside its padding: no
    // words, never smaller ones (12px is the floor).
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
        expect(line.length * 7.2).toBeLessThanOrEqual(room);
  });
});

// A block shows only whole lines (docs/RULES.md, T8; owner, round 11):
// "CMSC" / "330" over a time line cut in half, "MATH" / "240" / "0221"
// over a fourth line's letter tops. Lines go by the block's height as well
// as its width: one that doesn't fit whole isn't drawn.
describe("whole lines in a block", () => {
  const LINE = 16; // text-xs's line at 16px

  it("counts the lines a block holds inside its border and padding", () => {
    // 75 minutes at 1440: three lines in 6px of padding.
    expect(blockFit(84, LINE)).toEqual({ rows: 4, pad: 6 });
    expect(blockFit(64, LINE)).toEqual({ rows: 3, pad: 6 });
    // 50 minutes: two.
    expect(blockFit(49, LINE)).toEqual({ rows: 2, pad: 6 });
    // Half a pixel short still counts the line whole (layout rounding).
    expect(blockFit(47.6, LINE).rows).toBe(2);
  });

  it("gives up padding before a line, and a line before its type shrinks", () => {
    const two = blockFit(42, LINE);
    expect(two.rows).toBe(2);
    expect(two.pad).toBeGreaterThanOrEqual(2);
    expect(two.pad).toBeLessThan(6);
    expect(blockFit(24, LINE).rows).toBe(1);
    expect(blockFit(10, LINE).rows).toBe(0);
    expect(blockFit(0, LINE).rows).toBe(0);
    // Larger text, fewer lines.
    expect(blockFit(49, 32).rows).toBe(1);
    // Whatever the height, the lines and their padding stay inside it.
    for (let h = 24; h < 120; h++) {
      const { rows, pad } = blockFit(h, LINE);
      expect(rows * LINE + 2 * pad).toBeLessThanOrEqual(h - 4 + 0.5);
    }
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
  // "SYM 02…" in HIST200's 768px block). "SYM 0215" draws about 55px.
  it("fits a place only in room for all of it", () => {
    expect(fitsPlace("SYM 0215", 64)).toBe(true);
    expect(fitsPlace("SYM 0215", 54)).toBe(false);
    expect(fitsPlace("SYM 0215", null)).toBe(true);
    // Never less than it draws, here or where text draws wider.
    expect(fitsPlace("ESJ 0202", 55)).toBe(false);
    expect(fitsPlace("MTH 0303", 58)).toBe(false);
  });
});

// Review round 14: bare "2" and "3" blocks at 768px; round 15: a 30px
// block at 768px read only "+2". Every merged block names a class.
describe("moreLines", () => {
  it("names its first class and counts the rest, in whole parts", () => {
    expect(moreLines("STAT400", 3, 76, 2)).toEqual(["STAT400 +2"]);
    expect(moreLines("MATH240", 2, 46, 2)).toEqual(["MATH", "240 +1"]);
    // Narrower: its name, department over number (T8), the count under.
    expect(moreLines("MATH240", 2, 30, 3)).toEqual(["MATH", "240", "+1"]);
    expect(moreLines("MATH240", 2, 30, 2)).toEqual(["MATH", "240"]);
    // No room for the count: the name alone (its label counts them).
    expect(moreLines("STAT400", 3, 30, 1)).toEqual([]);
    expect(moreLines("STAT400", 3, 54, 1)).toEqual(["STAT400"]);
    expect(moreLines("STAT400", 3, 46, 2)).toEqual(["STAT", "400 +2"]);
    // One class folded: no "+0".
    expect(moreLines("STAT400", 1, 76, 2)).toEqual(["STAT400"]);
  });

  it("never starts its words with + nor says a bare number", () => {
    for (const room of [10, 20, 26, 30, 40, 50, 60, 80])
      for (const rows of [0, 1, 2, 3])
        for (const n of [1, 2, 3, 4])
          for (const [i, line] of moreLines(
            "CMSC351",
            n,
            room,
            rows,
          ).entries()) {
            // Its first line is its class's code, or its department (T8).
            if (i === 0) expect(line).toMatch(/^[A-Z]{4}/);
          }
    // No class in it, or no line's room: no words.
    expect(moreLines(null, 2, 30, 4)).toEqual([]);
    expect(moreLines("STAT400", 3, 58, 0)).toEqual([]);
  });
});

// Review round 15: a badge on a narrow block's first line pushed "STAT" /
// "400" 10px below "CMSC" / "351" beside it at 1024px.
describe("fitBadge", () => {
  it("keeps every line above the badge, and a line beside it that fits", () => {
    expect(fitBadge([25, 19, 22], 2, 2, 30)).toEqual({ badge: true, keep: 3 });
    expect(fitBadge([25, 19, 40], 2, 2, 30)).toEqual({ badge: true, keep: 2 });
  });

  it("isn't drawn where it would meet the code, or its block's first line", () => {
    expect(fitBadge([25, 19], 2, 1, 5)).toEqual({ badge: false, keep: 2 });
    expect(fitBadge([43], 1, 0, 60)).toEqual({ badge: false, keep: 1 });
  });

  it("counts the lines above it inside the block's border and padding", () => {
    // 69px (50 minutes at 1280): two lines clear the badge's corner.
    expect(rowsAboveBadge(69, 16)).toBe(2);
    // 36px: no line above it.
    expect(rowsAboveBadge(36, 16)).toBe(0);
    expect(rowsAboveBadge(46, 16)).toBe(1);
  });
});
