import { describe, expect, it } from "vitest";
import type { PushDevice } from "~/core/schema/notifications";
import { devicesWords, reminderStep, reminderWords } from "./reminder";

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
      "Off. Get one notification at 6pm the evening before something's due.",
    );
  });

  it("says ELMS's deadlines are left out while ELMS isn't syncing", () => {
    expect(
      reminderWords({
        on: true,
        devices: [device(true)],
        device: ok,
        elmsBehind: true,
      }),
    ).toBe(
      "At 6pm the evening before, on this device. Until ELMS syncs again, it covers only your own tasks.",
    );
  });

  it("says why it reaches nothing, and what to do", () => {
    expect(reminderWords({ on: true, devices: [], device: ok })).toBe(
      "On, but this device doesn't get notifications yet.",
    );
    expect(
      reminderWords({
        on: true,
        devices: [],
        device: { support: "ios-home-screen", permission: "default" },
      }),
    ).toBe(
      "On, but no device gets it yet. On iPhone, add Terpsicle to your Home Screen first.",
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

describe("the one step the reminder offers", () => {
  it("turns it on when it's off, and this device on when it can be", () => {
    expect(reminderStep({ on: false, devices: [], device: ok })).toBe(
      "Turn on",
    );
    expect(reminderStep({ on: true, devices: [], device: ok })).toBe(
      "Turn on here",
    );
    expect(
      reminderStep({ on: true, devices: [device(false)], device: ok }),
    ).toBe("Turn on here");
  });

  it("offers nothing it can't do here", () => {
    expect(
      reminderStep({ on: true, devices: [device(true)], device: ok }),
    ).toBeNull();
    expect(
      reminderStep({
        on: true,
        devices: [],
        device: { support: "ios-home-screen", permission: "default" },
      }),
    ).toBeNull();
    expect(
      reminderStep({
        on: true,
        devices: [],
        device: { support: "ok", permission: "denied" },
      }),
    ).toBeNull();
  });
});
