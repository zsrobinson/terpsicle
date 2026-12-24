import { describe, expect, it } from "vitest";
import { meetingKindWords } from "~/features/course-details/words";
import {
  blockFit,
  codeFace,
  codeLines,
  fitBadge,
  fitsPlace,
  kindPlace,
  largeWords,
  moreLines,
  rowsAboveBadge,
  wholeLines,
} from "./entries";
import { MIN_GHOST_LANE, MIN_READABLE_LANE, readableLane } from "./layout";

// Owner, review round 15: "'Dis': no cut words anywhere". A class's kind
// is its whole word, beside its code, else on the line under it, else
// only in its label and tooltip.
describe("kindPlace", () => {
  it("says the whole word beside the code where both fit one line", () => {
    expect(kindPlace("discussion", "CMSC131", null, 3)).toEqual({
      word: "Discussion",
      at: "beside",
    });
    expect(kindPlace("discussion", "CMSC131", 166, 3)).toEqual({
      word: "Discussion",
      at: "beside",
    });
  });

  it("puts it on its own line under the code where they don't share one", () => {
    // Two classes side by side at 1280: "CMSC131" and its word don't fit.
    expect(kindPlace("discussion", "CMSC131", 76, 3)).toEqual({
      word: "Discussion",
      at: "below",
    });
    expect(kindPlace("lab", "CHEM135", 52, 4)).toEqual({
      word: "Lab",
      at: "below",
    });
  });

  it("drops it whole, never a piece of it, with no line or room for it", () => {
    // One line: the code alone.
    expect(kindPlace("discussion", "CMSC131", 76, 1)).toBeNull();
    // A lane narrower than the word.
    expect(kindPlace("discussion", "CMSC131", 52, 5)).toBeNull();
    // No code drawn: no kind either.
    expect(kindPlace("lab", null, 200, 3)).toBeNull();
  });

  it("spells each kind as course details does, and only whole", () => {
    for (const kind of ["discussion", "lab"] as const)
      for (const room of [null, 30, 40, 60, 90, 120, 200])
        for (const rows of [1, 2, 3, 4]) {
          const placed = kindPlace(kind, "CMSC131", room, rows);
          if (placed) expect(placed.word).toBe(meetingKindWords(kind).long);
        }
  });
});

// A course code is one word: it never wraps ("STAT" over "400") and is
// never cut. A narrow block gives its padding first, then 12px for 10px.
describe("codeFace", () => {
  it("keeps 12px where the code fits it, giving padding first", () => {
    expect(codeFace("CMSC351", null)).toEqual({ pad: "roomy", small: false });
    expect(codeFace("CMSC351", 70)).toEqual({ pad: "roomy", small: false });
    expect(codeFace("CMSC351", 62)).toEqual({ pad: "snug", small: false });
    expect(codeFace("CMSC351", 58)).toEqual({ pad: "tight", small: false });
  });

  it("goes to 10px before it says nothing", () => {
    expect(codeFace("CMSC351", 54)).toEqual({ pad: "snug", small: true });
    expect(codeFace("CMSC351", 49)).toEqual({ pad: "tight", small: true });
    expect(codeFace("CMSC351", 44)).toBeNull();
    // A longer code needs more.
    expect(codeFace("CMSC250H", 54)).toBeNull();
    expect(codeFace("CMSC250H", 55)).toEqual({ pad: "tight", small: true });
  });

  it("reads in every lane the week keeps", () => {
    expect(codeFace("CMSC351", MIN_READABLE_LANE)).not.toBeNull();
    for (const code of ["CMSC351", "CMSC250H", "CMSC389NH"])
      expect(codeFace(code, readableLane(code.length)), code).not.toBeNull();
  });

  it("goes over two lines beside the sections being compared, never blank", () => {
    expect(codeLines("CMSC250H", 55).lines).toEqual(["CMSC250H"]);
    expect(codeLines("CMSC250H", 50).lines).toEqual(["CMSC", "250H"]);
    for (const code of ["CMSC351", "CMSC250H"])
      for (let width = MIN_GHOST_LANE; width < 120; width++)
        expect(codeLines(code, width).lines.join(""), `${width}px`).toBe(code);
    // Never the number alone.
    expect(codeLines("CMSC351", 24).lines).toEqual([]);
  });
});

// A block shows only whole lines (owner, round 11):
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
  // A place is whole or not drawn (review round 13:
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
  const say = (code: string | null, n: number, width: number, rows: number) =>
    moreLines(code, n, width, () => rows).lines;

  it("names its first class and counts the rest, in whole parts", () => {
    expect(say("STAT400", 3, 88, 2)).toEqual(["STAT400 +2"]);
    // Narrower: the count under its name, the name never broken.
    expect(say("MATH240", 2, 58, 2)).toEqual(["MATH240", "+1"]);
    // No line for the count: the name alone (its label counts them).
    expect(say("STAT400", 3, 58, 1)).toEqual(["STAT400"]);
    // One class folded: no "+0".
    expect(say("STAT400", 1, 82, 2)).toEqual(["STAT400"]);
  });

  it("takes a second line at 12px before one line at 10px", () => {
    // A tablet's day: both fit.
    expect(moreLines("ENGL393", 2, 68, () => 3)).toEqual({
      lines: ["ENGL393", "+1"],
      face: { pad: "roomy", small: false },
      dots: false,
    });
  });

  it("goes to 10px before it drops a word", () => {
    expect(moreLines("MATH240", 2, 50, () => 2)).toEqual({
      lines: ["MATH240", "+1"],
      face: { pad: "tight", small: true },
      dots: false,
    });
  });

  it("starts at the padding a class's block has at that width", () => {
    for (const width of [49, 52, 56, 58, 62, 66, 90])
      expect(
        moreLines("ENGL393", 2, width, () => 3, 2).face,
        `${width}px`,
      ).toEqual(codeFace("ENGL393", width));
  });

  it("draws its classes' dots after the count where they fit, never in a word's place", () => {
    expect(moreLines("ENGL393", 2, 68, () => 3, 2)).toMatchObject({
      lines: ["ENGL393", "+1"],
      dots: true,
    });
    // One line high: the count beside the name, and no room for dots.
    expect(moreLines("ENGL393", 2, 82, () => 1, 2)).toMatchObject({
      lines: ["ENGL393 +1"],
      dots: false,
    });
  });

  it("puts the code on two lines where one can't hold it, never blank", () => {
    // Six days on a 360px phone: 52px a day, 48 inside its margins.
    expect(moreLines("CMSC351", 2, 48, () => 2, 2)).toMatchObject({
      lines: ["CMSC", "351 +1"],
      dots: false,
    });
    // An eight-letter code on a 320px phone.
    expect(moreLines("CMSC250H", 2, 50, () => 2).lines).toEqual([
      "CMSC",
      "250H +1",
    ]);
    for (const code of ["CMSC351", "CMSC250H"])
      for (const n of [2, 3, 9])
        for (let width = 48; width < 120; width++)
          expect(say(code, n, width, 2).join(""), `${code} ${width}px`).toMatch(
            new RegExp(`^${code}`),
          );
  });

  it("starts with its class's whole code, or says nothing", () => {
    for (const width of [10, 20, 30, 40, 50, 60, 80])
      for (const rows of [0, 1, 2, 3])
        for (const n of [1, 2, 3, 4]) {
          const words = say("CMSC351", n, width, rows);
          if (words.length > 0) expect(words.join("")).toMatch(/^CMSC351/);
        }
    // No class in it, or no line's room: no words.
    expect(say(null, 2, 80, 4)).toEqual([]);
    expect(say("STAT400", 3, 80, 0)).toEqual([]);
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

describe("a wide week's larger words", () => {
  it("come once a day is wide and a 50-minute class keeps its three lines", () => {
    // 1920 × 1080, and a laptop.
    expect(largeWords(289, 108)).toBe(true);
    expect(largeWords(195, 108)).toBe(false);
    // Wide and short: at 14px a 50-minute class would lose its place.
    expect(largeWords(289, 91)).toBe(true);
    expect(largeWords(289, 90)).toBe(false);
  });
});
