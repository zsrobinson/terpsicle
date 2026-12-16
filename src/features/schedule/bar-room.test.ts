import { describe, expect, it } from "vitest";
import { monotoneFolds } from "~/lib/bar-folds";
import { barBandOf, frameSnapshotOf } from "~/lib/boot-hints";
import {
  decideBar,
  decideTerm,
  restoreFolds,
  stripSlots,
  TERM_LADDER,
  termThresholds,
} from "./bar-room";

describe("stripSlots", () => {
  it("gives every tab its own name's width, never a held place (review round 17: a 234px pill for 71px of name)", () => {
    // Three shown of five: the first three, each as wide as its name.
    const { slots, need } = stripSlots([100, 80, 90, 160, 120], 3);
    expect(slots).toEqual([100, 80, 90]);
    // Three tabs, the …, + and the overflow control (70), 4px apart.
    expect(need(70)).toBe(270 + 28 + 28 + 70 + 4 * 5);
  });

  it("needs no room for N more where every tab shows", () => {
    const { slots, need } = stripSlots([100, 80], 2);
    expect(slots).toEqual([100, 80]);
    expect(need(70)).toBe(180 + 28 + 28 + 4 * 3);
  });
});

describe("decideBar", () => {
  // Rooms at levels 0 to 6: the chip and credits give 200, the problems'
  // words 60, the product tabs 300, Feedback's word 75, the tag 40,
  // "Sign in"'s word 43.
  const rooms = [300, 500, 560, 860, 935, 975, 1018, 1095];
  const widths = [100, 120, 140, 160];
  it("shows every tab at the least level that fits them all", () => {
    // All four: 520 + 56 + 4 * 5 = 596: level 3 (860).
    expect(decideBar({ rooms, widths, more: 70 })).toEqual({
      level: 3,
      shown: 4,
    });
  });

  it("puts a tab in N more only once everything else has given way", () => {
    const tight = [100, 150, 200, 300, 400, 450, 480, 500];
    // Four need 596; three (100, 120, 140) need 360 + 56 + 70 + 20 = 506;
    // two (100, 120) 220 + 56 + 70 + 16 = 362: level 4.
    expect(decideBar({ rooms: tight, widths, more: 70 })).toEqual({
      level: 4,
      shown: 2,
    });
  });

  it("folds Sign in's word and the wordmark for the open schedule's own tab alone", () => {
    // Two of four need 100 + 120 + 56 + 70 + 16 = 362, room only at level
    // 7: one tab (100 + 56 + 70 + 12 = 238) at level 4 instead.
    const rooms = [100, 150, 200, 230, 240, 250, 300, 370];
    expect(decideBar({ rooms, widths, more: 70 })).toEqual({
      level: 4,
      shown: 1,
    });
    // Two schedules, both whole only at level 7 (100 + 120 + 56 + 12 =
    // 288): one beside "1 more" (100 + 56 + 91 + 12 = 259) at level 6.
    // Round 17 folded the wordmark for both instead, and so folded it at
    // that width and not a narrower one; a wider window never shows less
    // (the coordinator, review round 19).
    const two = [100, 120];
    expect(
      decideBar({
        rooms: [100, 150, 200, 230, 240, 250, 280, 290],
        widths: two,
        more: 91,
      }),
    ).toEqual({ level: 6, shown: 1 });
  });

  it("sizes the overflow control's room for the widest it can say at each count, whichever is open", () => {
    // The fourth schedule's name (150 wide) can stand in the control at
    // two or three tabs, so its room is held there, not "N more"'s.
    const over = (shown: number) => (shown <= 3 ? 150 : 70);
    // Three: 360 + 56 + 150 + 20 = 586; at level 3 (860).
    expect(
      decideBar({ rooms: [300, 500, 560, 860], widths, more: over }),
    ).toEqual({ level: 3, shown: 4 });
    // Four (596) and three (586) don't fit 560; two do, 220 + 56 + 150 +
    // 16 = 442, at level 1 (450).
    expect(decideBar({ rooms: [300, 450, 560], widths, more: over })).toEqual({
      level: 1,
      shown: 2,
    });
  });

  it("is a function of the rooms and widths alone: the same answer every time", () => {
    const a = decideBar({ rooms, widths, more: 70 });
    const b = decideBar({ rooms: [...rooms], widths: [...widths], more: 70 });
    expect(a).toEqual(b);
  });

  it("counts a fit a hair short as a fit", () => {
    expect(decideBar({ rooms: [595.95], widths, more: 70 }).shown).toBe(4);
  });
});

describe("restoreFolds", () => {
  it("brings back each earlier part that fits once a later one folds (review round 17: credits and chip hidden with 311px free)", () => {
    // Level 3 is needed (the product tabs fold); the credits (1, 60px)
    // and the chip (2, 90px) fit again in the 230px that leaves.
    const sizes: Record<number, number> = { 1: 60, 2: 90, 3: 400 };
    const fits = (folded: readonly number[]) =>
      [1, 2, 3]
        .filter((i) => !folded.includes(i))
        .reduce((sum, i) => sum + (sizes[i] ?? 0), 0) <=
      230 + 0;
    expect(restoreFolds(3, fits)).toEqual([3]);
  });

  it("keeps folded what doesn't fit, later parts first back", () => {
    const sizes: Record<number, number> = { 1: 60, 2: 90, 3: 400, 4: 75 };
    // 100px free once 3 and 4 fold: the chip (90) comes back before the credits.
    const fits = (folded: readonly number[]) =>
      [1, 2, 3, 4]
        .filter((i) => !folded.includes(i))
        .reduce((sum, i) => sum + (sizes[i] ?? 0), 0) <= 100;
    expect(restoreFolds(4, fits)).toEqual([1, 3, 4]);
  });

  it("folds nothing at level 0", () => {
    expect(restoreFolds(0, () => true)).toEqual([]);
  });
});

describe("monotoneFolds", () => {
  // Review round 19: Feedback's word at 1440 but its icon at 1280 and 1536,
  // as a tab more showed at each. A part folds wherever it folds at any
  // wider width, and its threshold is the widest such width, plus one.
  it("folds a part at every width narrower than the widest it folds at", () => {
    // Part 4 folds only in a band, 1500 to 1599px wide.
    const decide = (width: number) => (delta: number) =>
      width + delta >= 1500 && width + delta < 1600 ? [4] : [];
    expect(monotoneFolds(1280, decide(1280))).toEqual({
      folds: [4],
      thresholds: [0, 0, 0, 1600, 0, 0, 0],
    });
    expect(monotoneFolds(1700, decide(1700)).folds).toEqual([]);
  });

  it("never shows more at a narrower width", () => {
    const at = (w: number) => (w < 1100 ? [1, 2, 3] : w < 1400 ? [1] : [2]);
    let was: number[] = [];
    for (let width = 2000; width >= 1024; width -= 16) {
      const { folds } = monotoneFolds(width, (delta) => at(width + delta));
      for (const part of was) expect(folds).toContain(part);
      was = folds;
    }
  });
});

describe("the bar's bands and snapshot", () => {
  it("bands the window as the CSS does", () => {
    expect(barBandOf(767)).toBe("p");
    expect(barBandOf(768)).toBe("t");
    expect(barBandOf(1023)).toBe("t");
    expect(barBandOf(1024)).toBe("s");
    expect(barBandOf(1100)).toBe("m");
    expect(barBandOf(1280)).toBe("l");
    expect(barBandOf(1360)).toBe("n");
    expect(barBandOf(1536)).toBe("w");
    expect(barBandOf(1679)).toBe("w");
    expect(barBandOf(1680)).toBe("x");
  });

  it("keeps only a number for each level and term fold of a page's bands", () => {
    const nine = [1531, 1300, 1250, 1200, 0, 0, 0, 1400, 0];
    expect(
      frameSnapshotOf({
        bar: {
          "schedule:n": nine,
          "chat:w": ["x", 2, 3, 4, 5, 6, 7, 8, 9],
          "chat:x": [1, 2, 3],
          // Round 15's, per band alone and with no term: measured again.
          n: [1531, 1300, 1250, 1200, 0, 0, 0],
          "home:z": nine,
          "Bad Page:n": nine,
        },
      }),
    ).toEqual({ bar: { "schedule:n": nine } });
  });

  it("keeps only the slots' widths it knows, in range", () => {
    expect(
      frameSnapshotOf({
        widths: {
          "term-s": 125.333,
          "problems-l": 0,
          credits: -4,
          "problems-s": "48",
          other: 10,
        },
      }),
    ).toEqual({ widths: { "term-s": 125.33, "problems-l": 0 } });
  });
});

describe("the term's one order", () => {
  // The strip's room at each step of TERM_LADDER, 50px more per step.
  const ladder = (base: number) => TERM_LADDER.map((_, i) => base + 50 * i);

  it("folds the term only as far as the open schedule's own tab needs", () => {
    expect(decideTerm(ladder(300), 300)).toBe(0);
    // Short of it until the long form gives way (step 3).
    expect(decideTerm(ladder(300), 420)).toBe(1);
    // Then its tag (step 6).
    expect(decideTerm(ladder(300), 570)).toBe(2);
    // Never further than its last fold.
    expect(decideTerm(ladder(0), 5000)).toBe(2);
  });

  it("never shows less of the term as the window grows", () => {
    // The owner, review round 16: one order, monotonic in width. The room
    // grows one for one with the window; whatever the need, a wider window
    // folds the term no further.
    for (const need of [200, 333, 421, 560, 700]) {
      let was = Number.POSITIVE_INFINITY;
      for (let width = 1024; width <= 1920; width += 10) {
        const fold = decideTerm(ladder(width - 900), need);
        expect(fold).toBeLessThanOrEqual(was);
        was = fold;
      }
    }
  });

  it("agrees with decideTerm: the head script's fold is the one the bar settles on", () => {
    for (const need of [250, 380, 520]) {
      const kept = termThresholds(1300, ladder(400), need);
      let fold = 0;
      kept.forEach((from, i) => {
        if (1300 < from) fold = i + 1;
      });
      expect(fold, `need ${need}`).toBe(decideTerm(ladder(400), need));
    }
  });
});
