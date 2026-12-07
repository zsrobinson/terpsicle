import { describe, expect, it } from "vitest";
import { chordWords, groupShortcuts } from "~/core/keys";
import { PLAN_VIEWS } from "~/features/four-year/views";
import { TABS } from "~/features/schedule/tabs";
import { SHORTCUTS } from "./shortcut-list";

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
      "Chat",
      "Plan",
      "Todo",
    ]);
  });

  it("gives every shortcut a key and a label", () => {
    for (const s of SHORTCUTS) {
      expect(s.label.trim()).not.toBe("");
      expect(s.keys.length).toBeGreaterThan(0);
    }
  });
});
