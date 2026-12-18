import { describe, expect, it } from "vitest";
import {
  SETTINGS_GROUPS,
  SETTINGS_SECTIONS,
  sectionForHash,
  settingsSectionAt,
  visibleSections,
} from "./sections";

const ids = (sections: readonly { id: string }[]) => sections.map((s) => s.id);

describe("Settings' sections", () => {
  it("each has its own page under /settings, named by its id", () => {
    for (const s of SETTINGS_SECTIONS) expect(s.path).toBe(`/settings/${s.id}`);
    expect(new Set(SETTINGS_SECTIONS.map((s) => s.title)).size).toBe(
      SETTINGS_SECTIONS.length,
    );
  });

  // A heading over a row that says the same word says it twice
  // ("Notifications" over "Notifications", with seat alerts off).
  it("names no group by one of its own rows", () => {
    for (const group of SETTINGS_GROUPS) {
      const titles = SETTINGS_SECTIONS.filter((s) => s.group === group.id).map(
        (s) => s.title,
      );
      expect(titles).not.toContain(group.title);
    }
  });

  it("shows the account's sections only when signed in, seat alerts only where they're on", () => {
    expect(ids(visibleSections({ signedIn: false, seatAlerts: true }))).toEqual(
      ["account", "travel-times", "your-data"],
    );
    expect(ids(visibleSections({ signedIn: true, seatAlerts: false }))).toEqual(
      [
        "account",
        "notifications",
        "travel-times",
        "connected-apps",
        "your-data",
      ],
    );
    expect(ids(visibleSections({ signedIn: true, seatAlerts: true }))).toEqual(
      ids(SETTINGS_SECTIONS),
    );
  });

  it("finds the section a path is on, for the bar's crumb", () => {
    expect(settingsSectionAt("/settings/seat-alerts")?.title).toBe(
      "Seat alerts",
    );
    expect(settingsSectionAt("/settings/travel-times/")?.title).toBe(
      "Travel times",
    );
    expect(settingsSectionAt("/settings")).toBeNull();
    expect(settingsSectionAt("/settings/elsewhere")).toBeNull();
  });

  it("sends the old page's parts on to their sections", () => {
    expect(sectionForHash("#watching")?.path).toBe("/settings/seat-alerts");
    expect(sectionForHash("watching")?.path).toBe("/settings/seat-alerts");
    expect(sectionForHash("#connected-apps")?.path).toBe(
      "/settings/connected-apps",
    );
    expect(sectionForHash("")).toBeNull();
    expect(sectionForHash("#account")).toBeNull();
  });
});
