import { describe, expect, it } from "vitest";
import { comeOrder, SPARE, settle, withFloor } from "~/lib/bar-folds";
import { barBandOf, floorThresholds, frameSnapshotOf } from "~/lib/boot-hints";
import { decideStrip, foldsOf, stripSlots, stripThresholds } from "./bar-room";

describe("stripSlots", () => {
  it("gives every tab its own name's width, never a held place (review round 17: a 234px pill for 71px of name)", () => {
    // Three shown of five: the first three, each as wide as its name.
    const { slots, need } = stripSlots([100, 80, 90, 160, 120], 3);
    expect(slots).toEqual([100, 80, 90]);
    // Three tabs, + and the overflow control (70), 4px apart: the open
    // schedule's actions are the overflow control's (review round 20).
    expect(need(70)).toBe(270 + 28 + 70 + 4 * 4);
  });

  it("needs the open schedule's … and no overflow where every tab shows", () => {
    const { slots, need } = stripSlots([100, 80], 2);
    expect(slots).toEqual([100, 80]);
    expect(need(70)).toBe(180 + 28 + 28 + 4 * 3);
  });
});

describe("comeOrder and settle", () => {
  // Parts that cost the bar a set room each, whatever else shows.
  const costs: Record<string, number> = { a: 120, b: 40, c: 75, d: 0 };
  const bar = (base: number) => (shown: readonly string[]) =>
    base + shown.reduce((sum, id) => sum + (costs[id] ?? 0), 0);
  const comers = Object.keys(costs).map((id, rank) => ({ id, rank }));

  it("brings back the cheapest first, what takes no room at once", () => {
    const { order, short, idle } = comeOrder(comers, bar(-100));
    expect(order).toEqual(["d", "b", "c", "a"]);
    expect(short).toEqual([-100, -100, -60, 15, 135]);
    expect(idle).toEqual(["d"]);
  });

  it("keeps a chain in its order (the term's tag before its long form)", () => {
    const { order } = comeOrder(
      [
        { id: "tag", rank: 0 },
        { id: "long", rank: 1, after: "tag" },
      ],
      (shown) =>
        (shown.includes("tag") ? 40 : 0) + (shown.includes("long") ? 10 : 0),
    );
    expect(order).toEqual(["tag", "long"]);
  });

  it("shows as many as leave 8px, and nothing folded would fit (review round 20)", () => {
    for (let base = -300; base <= 50; base += 7) {
      const { order, short } = comeOrder(comers, bar(base));
      const { shown } = settle(1280, short);
      const empty = -(short[shown] ?? 0);
      for (const id of order.slice(shown))
        expect((costs[id] ?? 0) + SPARE, `${id} at ${base}`).toBeGreaterThan(
          empty,
        );
      if (shown > 0) expect(short[shown]).toBeLessThanOrEqual(-SPARE);
    }
  });

  it("never shows less as the window grows, and the widths agree with it", () => {
    const { short } = comeOrder(comers, bar(-100));
    const { from } = settle(1280, short);
    let was = 0;
    for (let width = 1024; width <= 1920; width += 1) {
      // The room grows one for one with the window.
      const { shown } = settle(
        width,
        short.map((s) => s - (width - 1280)),
      );
      expect(shown).toBeGreaterThanOrEqual(was);
      expect(from.filter((at) => width >= at).length, `${width}`).toBe(shown);
      was = shown;
    }
  });

  it("joins what a wider band folds where it starts", () => {
    expect(withFloor([1, 4], [2, 4, 7])).toEqual([1, 2, 4, 7]);
    expect(
      floorThresholds([0, 900, 0, 0, 0, 0, 0, 0, 0], {
        parts: [1, 2],
        term: 2,
        edge: 1024,
      }),
    ).toEqual([1024, 1024, 0, 0, 0, 0, 0, 1024, 1024]);
  });
});

describe("decideStrip", () => {
  // The strip's room with every part folded, and what each gives back: the
  // credits 60, the chip and count's words 115, the product tabs 300,
  // Feedback's word 70, the wordmark 80, the term's tag 40, its long form
  // 20.
  const gives: Record<number, number> = { 1: 60, 2: 115, 3: 300, 4: 70, 7: 80 };
  const room =
    (base: number) =>
    ({ parts, term }: { parts: number[]; term: number }) =>
      base -
      Object.entries(gives)
        .filter(([part]) => !parts.includes(Number(part)))
        .reduce((sum, [, w]) => sum + w, 0) -
      (term < 2 ? 40 : 0) -
      (term < 1 ? 20 : 0);
  const widths = [96, 150];
  const more = (k: number) => (k === 0 ? 170 : 150);

  it("shows a schedule's tab or a part, whichever fits, and leaves nothing that would fit folded", () => {
    for (let base = 300; base <= 1200; base += 13) {
      const { order, from } = decideStrip({
        width: 1280,
        room: room(base),
        widths,
        more,
      });
      const on = order.filter((_, i) => 1280 >= (from[i] ?? 0));
      const folds = foldsOf(on);
      const empty =
        room(base)(folds) -
        stripSlots(widths, folds.tabs).need(more(folds.tabs));
      expect(empty, `${base}`).toBeGreaterThanOrEqual(SPARE - 0.01);
      for (const part of folds.parts) {
        const back = { ...folds, parts: folds.parts.filter((p) => p !== part) };
        const left =
          room(base)(back) -
          stripSlots(widths, folds.tabs).need(more(folds.tabs));
        // A part that takes no room isn't this bar's.
        if (room(base)(back) !== room(base)(folds))
          expect(left, `part ${part} at ${base}`).toBeLessThan(SPARE);
      }
    }
  });

  it("keeps each part's and the term's width for the head script, which agrees with the bar", () => {
    const { order, from, idle } = decideStrip({
      width: 1280,
      room: room(900),
      widths,
      more,
    });
    const at = stripThresholds(order, from, idle);
    expect(at).toHaveLength(9);
    for (let width = 1024; width <= 1920; width += 16) {
      const on = order.filter(
        (id, i) => width >= (from[i] ?? 0) || idle.includes(id),
      );
      const folds = foldsOf(on);
      const parts = at
        .slice(0, 7)
        .map((w, i) => (width < w ? i + 1 : 0))
        .filter(Boolean);
      expect(parts, `${width}`).toEqual(folds.parts);
      const term = width < (at[8] ?? 0) ? 2 : width < (at[7] ?? 0) ? 1 : 0;
      expect(term, `${width}`).toBe(folds.term);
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
