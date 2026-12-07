import { describe, expect, it } from "vitest";
import { chordWords, groupShortcuts } from "~/core/keys";
import { PLAN_VIEWS } from "~/features/four-year/views";
import { TABS } from "~/features/schedule/tabs";
import { SEARCH_THIS_PRODUCT, SHORTCUTS } from "./shortcut-list";

describe("SHORTCUTS", () => {
  it("names each shortcut once", () => {
    const ids = SHORTCUTS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("lists every scheduler tab and Plan view by its key", () => {
    const keysIn = (area: string) =>
      SHORTCUTS.filter((s) => s.area === area).flatMap((s) =>
        s.keys.map((k) => chordWords(k, true)),
      );
    for (const tab of TABS) expect(keysIn("schedule")).toContain(tab.shortcut);
    for (const view of PLAN_VIEWS)
      expect(keysIn("plan")).toContain(view.shortcut);
  });

  it("starts with what works everywhere, then the products in color order", () => {
    expect(groupShortcuts(SHORTCUTS).map((g) => g.name)).toEqual([
      "Everywhere",
      "Schedule",
      "Reviews",
      "Chat",
      "Plan",
      "Todo",
    ]);
  });

  it("lists ⌘K as each product's own search, where it's bound", () => {
    const areas = SHORTCUTS.filter((s) =>
      s.keys.some((k) => k.mod && k.key === "K"),
    ).map((s) => [s.area, s.label]);
    expect(areas).toEqual([
      ["schedule", SEARCH_THIS_PRODUCT],
      ["reviews", SEARCH_THIS_PRODUCT],
      ["chat", SEARCH_THIS_PRODUCT],
      ["plan", SEARCH_THIS_PRODUCT],
    ]);
  });

  it("gives every shortcut a key and a label", () => {
    for (const s of SHORTCUTS) {
      expect(s.label.trim()).not.toBe("");
      expect(s.keys.length).toBeGreaterThan(0);
    }
  });
});
