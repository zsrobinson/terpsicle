import { describe, expect, it } from "vitest";
import { weekdayOf } from "~/core/ics/dates";
import { weekdayAt } from "~/features/calendar/agenda";
import { clockAt } from "./use-home";

// Review r10, the owner's rule (docs/RULES.md, "one today"): Home and the
// scheduler agree on today, on the person's own clock. A browser on UTC at
// Fri 00:45 had Home on Thursday (New York's date) and the phone's agenda
// on Friday (the device's).
describe("Home and the scheduler's agenda: one today", () => {
  const instants = [
    "2026-12-11T00:45:00Z",
    "2026-12-11T04:59:00Z",
    "2026-12-11T05:00:00Z",
    "2026-12-10T23:59:00Z",
    "2027-03-14T06:30:00Z",
  ];
  const zones = [
    "UTC",
    "America/New_York",
    "America/Los_Angeles",
    "Asia/Kolkata",
    "Pacific/Kiritimati",
    "Pacific/Pago_Pago",
  ];
  for (const zone of zones)
    it(`agree in ${zone}`, () => {
      for (const iso of instants) {
        const ms = Date.parse(iso);
        expect(weekdayOf(clockAt(ms, zone).today), iso).toBe(
          weekdayAt(new Date(ms), zone),
        );
      }
    });

  it("say Friday on a UTC clock at Fri 00:45, as the device does", () => {
    const ms = Date.parse("2026-12-11T00:45:00Z");
    expect(clockAt(ms, "UTC").today).toBe("2026-12-11");
    expect(weekdayAt(new Date(ms), "UTC")).toBe("F");
  });
});
