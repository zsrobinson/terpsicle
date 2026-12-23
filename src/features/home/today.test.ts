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

// Deadlines are New York's, as on /todo: on a Monday morning in Beijing,
// Sunday night's are still hours away, and still in This week.
describe("Home's deadlines go by New York's date, as Todo's do", () => {
  it.each([
    ["Asia/Shanghai", "2026-12-28T01:00:00Z", "2026-12-28", "2026-12-27"],
    ["America/Los_Angeles", "2026-12-28T06:00:00Z", "2026-12-27", "2026-12-28"],
    ["America/New_York", "2026-12-28T01:00:00Z", "2026-12-27", "2026-12-27"],
  ])("in %s at %s", (zone, iso, today, dueToday) => {
    const clock = clockAt(Date.parse(iso), zone);
    expect(clock).toMatchObject({ today, dueToday });
  });
});

// Class times are campus's, so the clock they're compared with is too. A
// phone in Los Angeles at noon Eastern called a 10am class "Next · in 1 hr"
// an hour after it ended, and one on UTC said "Your classes are done" at
// 9am Eastern, before either class.
describe("Home's class clock is campus's, on the person's own date", () => {
  it("is noon in Los Angeles at noon Eastern", () => {
    const clock = clockAt(
      Date.parse("2027-02-01T17:00:00Z"),
      "America/Los_Angeles",
    );
    expect(clock.today).toBe("2027-02-01");
    expect(clock.minutes).toBe(12 * 60);
  });

  it("is 9am on a UTC clock at 9am Eastern", () => {
    const clock = clockAt(Date.parse("2027-02-01T14:00:00Z"), "UTC");
    expect(clock.today).toBe("2027-02-01");
    expect(clock.minutes).toBe(9 * 60);
  });

  it("is before midnight while campus is still on the day before", () => {
    // Fri 00:45 on a UTC clock is Thu 7:45pm on campus: Friday's classes
    // are all still ahead.
    const clock = clockAt(Date.parse("2026-12-11T00:45:00Z"), "UTC");
    expect(clock.today).toBe("2026-12-11");
    expect(clock.minutes).toBe(19 * 60 + 45 - 1440);
  });

  it("is past midnight once campus is on the next day", () => {
    // Thu 10pm in Los Angeles is Fri 1am on campus: Thursday's classes
    // are all over.
    const clock = clockAt(
      Date.parse("2027-02-05T06:00:00Z"),
      "America/Los_Angeles",
    );
    expect(clock.today).toBe("2027-02-04");
    expect(clock.minutes).toBe(1440 + 60);
  });

  it("is the person's own clock on campus, daylight time included", () => {
    const clock = clockAt(
      Date.parse("2027-04-05T14:30:00Z"),
      "America/New_York",
    );
    expect(clock.today).toBe("2027-04-05");
    expect(clock.minutes).toBe(10 * 60 + 30);
  });
});
