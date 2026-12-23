import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  type PushDevice,
} from "~/core/schema/notifications";
import { FLAGS_OFF, useAccount } from "~/features/auth/account-store";
import { turnOnHere } from "~/features/notifications/this-device";
import { notificationsApi } from "~/server/fns/notifications";
import { TooltipProvider } from "~/ui/tooltip";
import { Reminder, reminderState } from "./reminder";

vi.mock("~/server/fns/notifications", () => ({
  notificationsApi: {
    settings: vi.fn(),
    setSettings: vi.fn(),
    devices: vi.fn(),
  },
}));
vi.mock("~/features/notifications/this-device", () => ({
  currentEndpoint: vi.fn(async () => undefined),
  notificationPermission: vi.fn(() => "default"),
  pushSupport: vi.fn(() => "ok"),
  turnOnHere: vi.fn(),
  TURN_ON_WORDS: {},
}));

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
    ).toEqual({
      checked: true,
      unavailable: false,
      line: null,
      offerHere: false,
    });
    // The account's setting is on, but nothing would get it: off, and a
    // press turns this browser on.
    expect(reminderState({ on: true, devices: [], device: ok })).toEqual({
      checked: false,
      unavailable: false,
      line: null,
      offerHere: false,
    });
    expect(
      reminderState({ on: false, devices: [device(true)], device: ok }),
    ).toEqual({
      checked: false,
      unavailable: false,
      line: null,
      offerHere: false,
    });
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
    ).toEqual({
      checked: false,
      unavailable: false,
      line: null,
      offerHere: false,
    });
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

  it("offers to turn it on here while it goes only to another device", () => {
    const only = { on: true, devices: [device(false)] };
    expect(reminderState({ ...only, device: ok }).offerHere).toBe(true);
    // ELMS not syncing hides neither the offer nor what it's about.
    expect(
      reminderState({ ...only, device: ok, elmsBehind: true }),
    ).toMatchObject({
      offerHere: true,
      line: "Goes to your other device, not this one. Only your own tasks until ELMS syncs again.",
    });
    // Never an offer this browser can't keep.
    for (const here of [denied, iphone, null])
      expect(reminderState({ ...only, device: here }).offerHere).toBe(false);
  });
});

describe("turning it on here", () => {
  afterEach(() => {
    useAccount.setState({ status: "loading", flags: FLAGS_OFF, user: null });
  });

  it("takes one press, and leaves your other device's reminder on", async () => {
    let devices = [device(false, "phone")];
    vi.mocked(notificationsApi.settings).mockResolvedValue({
      status: "ok",
      settings: { ...DEFAULT_NOTIFICATION_SETTINGS, todoDue: { push: true } },
      todoConnected: true,
    } as Awaited<ReturnType<typeof notificationsApi.settings>>);
    vi.mocked(notificationsApi.devices).mockImplementation(
      async () =>
        ({ devices }) as Awaited<ReturnType<typeof notificationsApi.devices>>,
    );
    vi.mocked(turnOnHere).mockImplementation(async () => {
      devices = [...devices, device(true, "here")];
      return "on";
    });
    useAccount.setState({
      status: "signed-in",
      flags: { ...FLAGS_OFF, signIn: true, push: true, todo: true },
      pushPublicKey: "key",
    });
    render(
      <TooltipProvider>
        <Reminder />
      </TooltipProvider>,
    );
    const user = userEvent.setup();
    // Its words say what it does: no tooltip over them (docs/RULES.md §7).
    const here = await screen.findByRole("button", { name: "Turn on here" });
    expect(here).not.toHaveAttribute("data-tooltip");
    await user.click(here);
    expect(turnOnHere).toHaveBeenCalledWith("key");
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Turn on here" })).toBeNull(),
    );
    expect(screen.getByRole("switch")).toBeChecked();
    expect(notificationsApi.setSettings).not.toHaveBeenCalled();
  });

  it("says when the change didn't save, as the switch goes back", async () => {
    vi.mocked(notificationsApi.settings).mockResolvedValue({
      status: "ok",
      settings: { ...DEFAULT_NOTIFICATION_SETTINGS, todoDue: { push: true } },
      todoConnected: true,
    } as Awaited<ReturnType<typeof notificationsApi.settings>>);
    vi.mocked(notificationsApi.devices).mockResolvedValue({
      devices: [device(true)],
    } as Awaited<ReturnType<typeof notificationsApi.devices>>);
    vi.mocked(notificationsApi.setSettings).mockRejectedValue(
      new TypeError("Failed to fetch"),
    );
    useAccount.setState({
      status: "signed-in",
      flags: { ...FLAGS_OFF, signIn: true, push: true, todo: true },
      pushPublicKey: "key",
    });
    render(
      <TooltipProvider>
        <Reminder />
      </TooltipProvider>,
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole("switch"));
    expect(notificationsApi.setSettings).toHaveBeenCalledWith({
      settings: { todoDue: { push: false } },
    });
    expect(
      await screen.findByText(
        /^That didn't go through\. Check your connection/,
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("switch")).toBeChecked();
  });
});
