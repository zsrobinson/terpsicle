import { describe, expect, it } from "vitest";
import type { PushDevice } from "~/core/schema/notifications";
import { devicesWords, reminderWords } from "./reminder";

const device = (current: boolean, id = "d"): PushDevice => ({
  id,
  label: null,
  createdAt: "2026-09-01T00:00:00.000Z",
  lastSuccessAt: null,
  current,
});
const ok = { support: "ok" as const, permission: "granted" as const };

describe("what Due tomorrow will do, in words", () => {
  it("names the devices it reaches, this one first", () => {
    expect(devicesWords([device(true)])).toBe("on this device");
    expect(devicesWords([device(true, "a"), device(false, "b")])).toBe(
      "on this device and 1 other",
    );
    expect(devicesWords([device(false, "a"), device(false, "b")])).toBe(
      "on 2 devices",
    );
    expect(devicesWords([device(false)])).toBe("on 1 device");
  });

  it("says when it comes, and where", () => {
    expect(
      reminderWords({ on: true, devices: [device(true)], device: ok }),
    ).toBe("At 6pm the evening before, on this device.");
    expect(reminderWords({ on: false, devices: [], device: ok })).toBe(
      "Off. Turn it on to hear about tomorrow's deadlines at 6pm.",
    );
  });

  it("says why it reaches nothing, and what to do", () => {
    expect(reminderWords({ on: true, devices: [], device: ok })).toBe(
      "On, but no device gets notifications yet.",
    );
    expect(
      reminderWords({
        on: true,
        devices: [],
        device: { support: "ios-home-screen", permission: "default" },
      }),
    ).toBe(
      "On, but no device gets notifications yet. On iPhone, add Terpsicle to your Home Screen first.",
    );
    expect(
      reminderWords({
        on: true,
        devices: [],
        device: { support: "ok", permission: "denied" },
      }),
    ).toBe(
      "On, but your browser blocks notifications for Terpsicle. Allow them in its site settings.",
    );
  });
});
