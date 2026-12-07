import { describe, expect, it } from "vitest";
import {
  BADGE_MARGIN,
  badgeSpot,
  chordWords,
  groupShortcuts,
  type Shortcut,
} from "./list";

describe("chordWords", () => {
  it("reads as a Mac draws it", () => {
    expect(chordWords({ key: "Z", mod: true }, true)).toBe("⌘Z");
    expect(chordWords({ key: "Z", mod: true, shift: true }, true)).toBe("⇧⌘Z");
    expect(chordWords({ mod: true }, true)).toBe("⌘");
    expect(chordWords({ key: "/" }, true)).toBe("/");
  });

  it("spells the modifiers out elsewhere", () => {
    expect(chordWords({ key: "Z", mod: true }, false)).toBe("Ctrl+Z");
    expect(chordWords({ key: "Z", mod: true, shift: true }, false)).toBe(
      "Ctrl+Shift+Z",
    );
    expect(chordWords({ mod: true }, false)).toBe("Ctrl");
    expect(chordWords({ key: "Esc" }, false)).toBe("Esc");
  });
});

describe("groupShortcuts", () => {
  const entry = (id: string, area: Shortcut["area"]): Shortcut => ({
    id,
    label: id,
    area,
    keys: [{ key: id }],
  });

  it("groups by area in color order, keeping each area's order, and drops empty areas", () => {
    const groups = groupShortcuts([
      entry("q", "todo"),
      entry("1", "schedule"),
      entry("k", "everywhere"),
      entry("2", "schedule"),
    ]);
    expect(groups.map((g) => [g.name, g.shortcuts.map((s) => s.id)])).toEqual([
      ["Everywhere", ["k"]],
      ["Schedule", ["1", "2"]],
      ["Todo", ["q"]],
    ]);
  });
});

describe("badgeSpot", () => {
  const viewport = { width: 1000, height: 800 };

  it("sits on the control's top-right corner", () => {
    expect(
      badgeSpot({ top: 100, left: 200, right: 240, bottom: 132 }, viewport),
    ).toEqual({ x: 238, y: 102 });
  });

  it("stays inside the window", () => {
    expect(
      badgeSpot({ top: 0, left: 960, right: 1000, bottom: 30 }, viewport),
    ).toEqual({ x: 1000 - BADGE_MARGIN, y: BADGE_MARGIN });
  });

  it("is null for a control that's empty or off screen", () => {
    expect(
      badgeSpot({ top: 10, left: 10, right: 10, bottom: 10 }, viewport),
    ).toBeNull();
    expect(
      badgeSpot({ top: -50, left: 10, right: 40, bottom: -10 }, viewport),
    ).toBeNull();
    expect(
      badgeSpot({ top: 900, left: 10, right: 40, bottom: 930 }, viewport),
    ).toBeNull();
  });
});
