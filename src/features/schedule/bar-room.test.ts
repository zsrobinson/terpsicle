import { describe, expect, it } from "vitest";
import { barBandOf, frameSnapshotOf } from "~/lib/boot-hints";
import {
  crowdThresholds,
  decideBar,
  decideTerm,
  stripSlots,
  TERM_LADDER,
  termThresholds,
} from "./bar-room";

describe("stripSlots", () => {
  it("holds the last slot at the widest tab that may take it", () => {
    // Three shown of five: the third slot is the widest of the last three.
    const { slots, need } = stripSlots([100, 80, 90, 160, 120], 3);
    expect(slots).toEqual([100, 80, 160]);
    // Three tabs, the …, "N more" (70) and +, 4px apart.
    expect(need(70)).toBe(340 + 28 + 70 + 28 + 4 * 5);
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
    // Four need 596; three (100, 120, 160) need 380 + 56 + 70 + 20 = 526;
    // two (100, 160) 260 + 56 + 70 + 16 = 402: level 5.
    expect(decideBar({ rooms: tight, widths, more: 70 })).toEqual({
      level: 5,
      shown: 2,
    });
  });

  it("folds Sign in's word and the wordmark only for the open schedule's own tab", () => {
    // Two tabs need 100 + 160 + 56 + 70 + 16 = 402; one, 160 + 56 + 70 +
    // 12 = 298 (its place held at the widest). Room for two only at levels
    // 6 and 7: one tab, at level 6, not two at 7.
    const rooms = [100, 150, 200, 250, 280, 290, 300, 410];
    expect(decideBar({ rooms, widths, more: 70 })).toEqual({
      level: 6,
      shown: 1,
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

describe("crowdThresholds", () => {
  it("agrees with decideBar: the head script's level is the one the bar settles on", () => {
    const widths = [100, 120, 140, 160];
    const offsets = [0, 200, 260, 560, 635, 675, 718, 795];
    const at = (width: number) => offsets.map((o) => width - 1000 + o);
    const decided = decideBar({ rooms: at(1300), widths, more: 70 });
    const need = stripSlots(widths, decided.shown).need(70);
    const kept = crowdThresholds(1300, at(1300), need);
    let level = 0;
    kept.forEach((from, i) => {
      if (1300 < from) level = i + 1;
    });
    expect(level).toBe(decided.level);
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
