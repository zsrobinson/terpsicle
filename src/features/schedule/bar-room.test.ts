import { describe, expect, it } from "vitest";
import { barBandOf, frameSnapshotOf } from "~/lib/boot-hints";
import { barCrowd } from "./bar-room";

describe("barCrowd", () => {
  // The chip and the credits give 200, the names 250, the marks 60.
  const at = (room: number, now: 0 | 1 | 2 | 3 = 0) =>
    barCrowd({ room, need: 300, grows: [200, 250, 60], now });

  it("keeps everything where the tabs fit beside it", () => {
    expect(at(810)).toBe(0);
  });

  it("takes the chip and the credits first, then the names, then the marks", () => {
    expect(at(809)).toBe(1);
    expect(at(610)).toBe(1);
    expect(at(609)).toBe(2);
    expect(at(360)).toBe(2);
    expect(at(359)).toBe(3);
    expect(at(100)).toBe(3);
  });

  it("decides from room that doesn't depend on it, a pixel's give on the way back", () => {
    expect(at(810, 3)).toBe(1);
    expect(at(811, 3)).toBe(0);
  });

  it("skips what isn't there at this width", () => {
    expect(
      barCrowd({ room: 200, need: 300, grows: [0, 250, 60], now: 0 }),
    ).toBe(3);
    expect(barCrowd({ room: 100, need: 300, grows: [0, 0, 0], now: 0 })).toBe(
      0,
    );
  });
});

describe("the bar's bands and snapshot", () => {
  it("bands the window as the CSS does", () => {
    expect(barBandOf(1099)).toBeNull();
    expect(barBandOf(1100)).toBe("m");
    expect(barBandOf(1360)).toBe("n");
    expect(barBandOf(1536)).toBe("w");
    expect(barBandOf(1679)).toBe("w");
    expect(barBandOf(1680)).toBe("x");
  });

  it("keeps only numbers for the bar's bands", () => {
    expect(
      frameSnapshotOf({
        bar: { n: [1531, 1531, 1300], w: ["x", 2, 3], x: [1, 2], z: [1, 2, 3] },
      }),
    ).toEqual({ bar: { n: [1531, 1531, 1300] } });
  });
});
