import { describe, expect, it } from "vitest";
import { barBandOf, frameSnapshotOf } from "~/lib/boot-hints";
import { barCrowd, crowdThresholds } from "./bar-room";

describe("barCrowd", () => {
  // The chip and the credits give 200, the names 250, the marks 60,
  // Feedback's word 75, the term's tag 30, the wordmark's name 80, the
  // product's name 70.
  const grows = [200, 250, 60, 75, 30, 80, 70];
  const at = (room: number, now = 0) =>
    barCrowd({ room, need: 300, grows, now });

  it("counts a fit a hair short as a fit, so it never sticks past a reload", () => {
    // Review round 13, 1024px: 530.953 of room for 461 at level 6, and a
    // pass later 531: level 7, then held by the pixel of hysteresis.
    const tight = [0, 0, 0, 0, 44, 77.953, 70];
    expect(barCrowd({ room: 530.953, need: 461, grows: tight, now: 2 })).toBe(
      6,
    );
  });

  it("keeps everything where the tabs fit beside it", () => {
    expect(at(1065)).toBe(0);
  });

  it("gives way in turn: the chip and credits, the names, the marks, Feedback's word, the tag, the wordmark's name, the product's", () => {
    expect(at(1064)).toBe(1);
    expect(at(865)).toBe(1);
    expect(at(864)).toBe(2);
    expect(at(615)).toBe(2);
    expect(at(614)).toBe(3);
    expect(at(555)).toBe(3);
    expect(at(554)).toBe(4);
    expect(at(480)).toBe(4);
    expect(at(479)).toBe(5);
    expect(at(450)).toBe(5);
    expect(at(449)).toBe(6);
    // Room for the product's name but not the wordmark's: it keeps its
    // name (review round 11, 104px free where both need 148).
    expect(at(370)).toBe(6);
    expect(at(369)).toBe(7);
    expect(at(100)).toBe(7);
  });

  it("decides from room that doesn't depend on it, a pixel's give on the way back", () => {
    expect(at(1065, 6)).toBe(1);
    expect(at(1066, 6)).toBe(0);
  });

  it("skips what isn't there at this width", () => {
    expect(
      barCrowd({
        room: 400,
        need: 300,
        grows: [0, 0, 0, 0, 30, 80, 70],
        now: 0,
      }),
    ).toBe(6);
    expect(
      barCrowd({
        room: 100,
        need: 300,
        grows: [0, 250, 60, 0, 0, 0, 0],
        now: 0,
      }),
    ).toBe(3);
    expect(
      barCrowd({ room: 100, need: 300, grows: [0, 0, 0, 0, 0, 0, 0], now: 0 }),
    ).toBe(0);
  });
});

describe("crowdThresholds", () => {
  it("gives the window width below which each level is taken, 0 past the last that gives", () => {
    expect(crowdThresholds(1000, [0, 250, 60, 75, 0, 0])).toEqual([
      1385, 1385, 1135, 1075, 0, 0,
    ]);
  });

  it("agrees with barCrowd: the head script's level is the one the bar settles on", () => {
    const grows = [0, 250, 60, 75, 30, 80, 70];
    // The window less the strip's room is 700; the tabs need 300.
    const at = crowdThresholds(700 + 300, grows);
    for (let width = 900; width <= 1700; width += 7) {
      const room = width - 700;
      let level = 0;
      at.forEach((from, i) => {
        if (width < from) level = i + 1;
      });
      expect(barCrowd({ room, need: 300, grows, now: 0 }), `${width}px`).toBe(
        level,
      );
    }
  });
});

describe("the bar's bands and snapshot", () => {
  it("bands the window as the CSS does", () => {
    expect(barBandOf(1023)).toBeNull();
    expect(barBandOf(1024)).toBe("s");
    expect(barBandOf(1100)).toBe("m");
    expect(barBandOf(1360)).toBe("n");
    expect(barBandOf(1536)).toBe("w");
    expect(barBandOf(1679)).toBe("w");
    expect(barBandOf(1680)).toBe("x");
  });

  it("keeps only a number for each level of the bar's bands", () => {
    expect(
      frameSnapshotOf({
        bar: {
          n: [1531, 1531, 1300, 1200, 0, 0, 0],
          w: ["x", 2, 3, 4, 5, 6, 7],
          x: [1, 2, 3],
          // Six levels: a snapshot from before the product's name had a
          // level of its own (review round 11), dropped and measured again.
          m: [1, 2, 3, 4, 5, 6],
          z: [1, 2, 3, 4, 5, 6, 7],
        },
      }),
    ).toEqual({ bar: { n: [1531, 1531, 1300, 1200, 0, 0, 0] } });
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
