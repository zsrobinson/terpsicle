import { describe, expect, it } from "vitest";
import { tabsThatFit } from "./bar-room";

// Each control is 4px from the next; ⋯ and + are 28px each.
const ENDS = 28 + 4 + 28;

describe("tabsThatFit", () => {
  const more = () => 70;

  it("shows every tab where they all fit, with no picker's room held", () => {
    expect(tabsThatFit([100, 80], more, 100 + 4 + 80 + 4 + ENDS)).toBe(2);
  });

  it("puts what doesn't fit whole behind the picker, with room for it", () => {
    const one = 100 + 4 + 70 + 4 + ENDS;
    expect(tabsThatFit([100, 80], more, one)).toBe(1);
    expect(tabsThatFit([100, 80], more, one - 1)).toBe(0);
  });

  it("holds the widest the picker can say for the schedules behind it", () => {
    const byCount = (k: number) => (k === 2 ? 160 : 70);
    const two = 100 + 4 + 80 + 4 + ENDS;
    expect(tabsThatFit([100, 80, 200], byCount, two + 160 + 4)).toBe(2);
    expect(tabsThatFit([100, 80, 200], byCount, two + 159 + 4)).toBe(1);
  });

  it("never shows fewer as the bar grows", () => {
    let last = 0;
    for (let room = 0; room < 600; room += 3) {
      const shown = tabsThatFit([100, 80, 90, 140], more, room);
      expect(shown).toBeGreaterThanOrEqual(last);
      last = shown;
    }
    expect(last).toBe(4);
  });
});
