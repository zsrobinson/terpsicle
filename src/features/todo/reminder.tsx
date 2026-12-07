import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Bell, BellOff } from "lucide-react";
import { useEffect, useState } from "react";
import { SectionHeader } from "~/components/panel";
import { channelOn, withChannel } from "~/core/notifications";
import type { PushDevice } from "~/core/schema/notifications";
import { elmsTrusted } from "~/core/todo";
import { useAccount } from "~/features/auth/account-store";
import {
  notificationSettingsQuery,
  pushDevicesQuery,
  saveSettingsMutation,
  settingsKeys,
} from "~/features/notifications/settings-queries";
import {
  notificationPermission,
  type PushSupport,
  pushSupport,
  TURN_ON_WORDS,
  turnOnHere,
} from "~/features/notifications/this-device";
import { Button } from "~/ui/button";
import { ListRow } from "~/ui/list-row";
import { WithTooltip } from "~/ui/tooltip";
import { useNow } from "./todo-bar";
import { useElmsSync } from "./use-todo";

// What "Due tomorrow" will do, where the deadlines are (V3.md §4): on or
// off, when, and which devices get it, in words, with the one step that
// would make it reach you when it wouldn't: turning it on, or turning
// notifications on for this device (as the ask after connecting does).
// Everything else about it (quiet hours, other devices) is in Settings.

export const NOTIFICATION_SETTINGS_PATH = "/settings/notifications";

interface ThisDevice {
  support: PushSupport;
  permission: NotificationPermission;
}

/** What this browser can do about notifications, read after mount. */
function useThisDevice(): ThisDevice | null {
  const [device, setDevice] = useState<ThisDevice | null>(null);
  useEffect(() => {
    setDevice({
      support: pushSupport(),
      permission: notificationPermission(),
    });
  }, []);
  return device;
}

/** "on this device", "on this device and 1 other", "on 2 devices". */
export function devicesWords(devices: readonly PushDevice[]): string {
  const here = devices.some((d) => d.current);
  const others = devices.length - (here ? 1 : 0);
  if (here)
    return others === 0
      ? "on this device"
      : `on this device and ${others} other${others === 1 ? "" : "s"}`;
  return `on ${others} device${others === 1 ? "" : "s"}`;
}

/** Whether this browser could get notifications with a tap here. */
export function canTurnOnHere(device: ThisDevice | null): boolean {
  return device?.support === "ok" && device.permission !== "denied";
}

/**
 * The reminder's state in one line: off; on and where it goes; or on with
 * nowhere to go, and why this device isn't one.
 */
export function reminderWords({
  on,
  devices,
  device,
  elmsBehind = false,
}: {
  on: boolean;
  devices: readonly PushDevice[];
  device: ThisDevice | null;
  /**
   * ELMS is connected but not trusted (stopped sharing, or no good read in
   * 26 hours): the reminder leaves its deadlines out (`elmsTrusted`).
   */
  elmsBehind?: boolean;
}): string {
  if (!on)
    return "Off. Get one notification at 6pm the evening before something's due.";
  if (devices.length > 0)
    return elmsBehind
      ? `At 6pm the evening before, ${devicesWords(devices)}. Until ELMS syncs again, it covers only your own tasks.`
      : `At 6pm the evening before, ${devicesWords(devices)}.`;
  if (device?.support === "ios-home-screen")
    return "On, but no device gets it yet. On iPhone, add Terpsicle to your Home Screen first.";
  if (device?.permission === "denied")
    return "On, but your browser blocks notifications for Terpsicle. Allow them in its site settings.";
  return "On, but this device doesn't get notifications yet.";
}

/**
 * The one step that makes it reach you, if there's one to take here:
 * turning it on, or turning notifications on for this device (the
 * browser's prompt needs this tap).
 */
export function reminderStep({
  on,
  devices,
  device,
}: {
  on: boolean;
  devices: readonly PushDevice[];
  device: ThisDevice | null;
}): "Turn on" | "Turn on here" | null {
  if (!on) return "Turn on";
  const here = devices.some((d) => d.current);
  return !here && canTurnOnHere(device) ? "Turn on here" : null;
}

/** The sidebar's Reminder section; nothing where push is off. */
export function ReminderSection() {
  const pushOn = useAccount((s) => s.flags.push);
  const publicKey = useAccount((s) => s.pushPublicKey);
  const client = useQueryClient();
  const settings = useQuery({
    ...notificationSettingsQuery(),
    enabled: pushOn,
  });
  const devices = useQuery({ ...pushDevicesQuery(), enabled: pushOn });
  const save = useMutation(saveSettingsMutation());
  const device = useThisDevice();
  const { feed } = useElmsSync();
  const { now } = useNow();
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Nothing to say until both are in: a guess would be a promise.
  if (!pushOn || !settings.data || !devices.data) return null;
  const current = settings.data.settings;
  const state = {
    on: channelOn(current, "todo-due", "push"),
    devices: devices.data,
    device,
    elmsBehind: feed !== null && !elmsTrusted(feed, now),
  };
  const step = reminderStep(state);
  const takeStep = async () => {
    setProblem(null);
    setWorking(true);
    try {
      if (!state.on)
        save.mutate(withChannel(current, "todo-due", "push", true));
      const here = state.devices.some((d) => d.current);
      if (!here && canTurnOnHere(device) && publicKey) {
        const result = await turnOnHere(publicKey);
        if (result !== "on") setProblem(TURN_ON_WORDS[result]);
        await client.invalidateQueries({ queryKey: settingsKeys.devices });
      }
    } finally {
      setWorking(false);
    }
  };
  const Icon = state.on && state.devices.length > 0 ? Bell : BellOff;
  return (
    <section aria-label="Reminder">
      <SectionHeader level={2} title="Reminder" />
      <ListRow
        as="div"
        align="start"
        lead={
          <Icon
            size={12}
            strokeWidth={2}
            aria-hidden="true"
            className="mt-1 text-muted"
          />
        }
        className="py-3"
      >
        <div className="flex min-h-5 items-center justify-between gap-2">
          <span className="emph-label text-xs">Due tomorrow</span>
          <WithTooltip label="Change reminders, quiet hours and devices in Settings">
            <Link
              to={NOTIFICATION_SETTINGS_PATH}
              // On phones its padding makes it a 48px target.
              className="emph-secondary text-xs underline decoration-hairline-strong underline-offset-2 hover:text-fg hover:decoration-fg max-md:-my-4 max-md:py-4"
            >
              Settings
            </Link>
          </WithTooltip>
        </div>
        <p className="emph-secondary mt-0.5 text-xs">
          {reminderWords(state)}
          {problem ? <span className="block pt-1">{problem}</span> : null}
        </p>
        {step && (step === "Turn on" || publicKey) ? (
          <WithTooltip
            label={
              step === "Turn on"
                ? "Remind me at 6pm the evening before something's due"
                : "Your browser asks you to allow notifications"
            }
          >
            <Button
              size="sm"
              variant="outline"
              className="mt-2"
              disabled={working}
              onClick={() => void takeStep()}
            >
              {working ? "Turning on…" : step}
            </Button>
          </WithTooltip>
        ) : null}
      </ListRow>
    </section>
  );
}
