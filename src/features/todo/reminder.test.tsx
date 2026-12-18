import { describe, expect, it } from "vitest";
import type { PushDevice } from "~/core/schema/notifications";
import { reminderState } from "./reminder";

const device = (current: boolean, id = "d"): PushDevice => ({
  id,
  label: null,
  createdAt: "2026-09-01T00:00:00.000Z",
  lastSuccessAt: null,
  current,
});
const ok = { support: "ok" as const, permission: "granted" as const };
const denied = { support: "ok" as const, permission: "denied" as const };
const iphone = {
  support: "ios-home-screen" as const,
  permission: "default" as const,
};

describe("the reminder switch", () => {
  it("is on only when a notification would reach a device", () => {
    expect(
      reminderState({ on: true, devices: [device(true)], device: ok }),
    ).toEqual({ checked: true, unavailable: false, line: null });
    // The account's setting is on, but nothing would get it: off, and a
    // press turns this browser on.
    expect(reminderState({ on: true, devices: [], device: ok })).toEqual({
      checked: false,
      unavailable: false,
      line: null,
    });
    expect(
      reminderState({ on: false, devices: [device(true)], device: ok }),
    ).toEqual({ checked: false, unavailable: false, line: null });
  });

  it("says why it can't be turned on here", () => {
    expect(
      reminderState({ on: false, devices: [], device: denied }),
    ).toMatchObject({
      unavailable: true,
      line: "Your browser blocks notifications. Allow them in its site settings.",
    });
    expect(
      reminderState({ on: true, devices: [], device: iphone }),
    ).toMatchObject({
      unavailable: true,
      line: "On iPhone, add Terpsicle to your Home Screen first.",
    });
  });

  it("stays usable for another device when this one's blocked", () => {
    expect(
      reminderState({ on: false, devices: [device(false)], device: denied }),
    ).toEqual({ checked: false, unavailable: false, line: null });
    expect(
      reminderState({ on: true, devices: [device(false)], device: denied }),
    ).toMatchObject({
      checked: true,
      line: "Goes to your other device, not this one.",
    });
    expect(
      reminderState({
        on: true,
        devices: [device(false, "a"), device(false, "b")],
        device: ok,
      }).line,
    ).toBe("Goes to your 2 other devices, not this one.");
  });

  it("says ELMS's deadlines are left out while ELMS isn't syncing", () => {
    expect(
      reminderState({
        on: true,
        devices: [device(true)],
        device: ok,
        elmsBehind: true,
      }).line,
    ).toBe("Only your own tasks until ELMS syncs again.");
  });
});
