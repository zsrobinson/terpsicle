import { describe, expect, it } from "vitest";
import { userClock } from "./clock";

describe("userClock", () => {
  it("reads the date, minutes and weekday on the given zone's clock", () => {
    // Fri Dec 11, 2026, 00:45 UTC: Thursday evening in New York.
    const ms = Date.parse("2026-12-11T00:45:00Z");
    expect(userClock(ms, "UTC")).toEqual({
      date: "2026-12-11",
      minutes: 45,
      weekday: "F",
    });
    expect(userClock(ms, "America/New_York")).toEqual({
      date: "2026-12-10",
      minutes: 19 * 60 + 45,
      weekday: "Th",
    });
    // Odd offsets: +5:30 and +14.
    expect(userClock(ms, "Asia/Kolkata")).toMatchObject({
      date: "2026-12-11",
      minutes: 6 * 60 + 15,
    });
    expect(userClock(ms, "Pacific/Kiritimati").date).toBe("2026-12-11");
  });

  it("reads midnight as 0, never 24", () => {
    expect(userClock(Date.parse("2026-12-11T00:00:00Z"), "UTC").minutes).toBe(
      0,
    );
  });
});
