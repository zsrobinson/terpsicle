import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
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
import { Switch } from "~/ui/switch";
import { useNow } from "./todo-bar";
import { useElmsSync } from "./use-todo";

// "Due tomorrow" (V3.md §4) where the deadlines are: one switch at the
// panel's foot. It's on only when a notification would really reach you, and
// turning it on asks the browser for this device. A line under it says what
// stands in the way, when something does. Quiet hours and other devices are
// in Settings.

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

/** Why this browser can't get notifications; null when a press could do it. */
function blockedWords(device: ThisDevice | null): string | null {
  if (device?.support === "ios-home-screen")
    return "On iPhone, add Terpsicle to your Home Screen first.";
  if (device?.support === "unsupported")
    return "This browser can't show notifications.";
  if (device?.permission === "denied")
    return "Your browser blocks notifications. Allow them in its site settings.";
  return null;
}

/** The account didn't take the change: the switch went back. */
const NOT_SAVED =
  "That didn't go through. Check your connection and try again.";

/**
 * The switch as it stands, the line under it, if it needs one, and whether
 * to offer this device: the switch is on for another already, so pressing
 * it would only turn that one off.
 */
export function reminderState({
  on,
  devices,
  device,
  elmsBehind = false,
}: {
  /** The account's setting, which every device shares. */
  on: boolean;
  devices: readonly PushDevice[];
  device: ThisDevice | null;
  /**
   * ELMS is connected but not trusted (stopped sharing, or no good read in
   * 26 hours): the reminder leaves its deadlines out (`elmsTrusted`).
   */
  elmsBehind?: boolean;
}): {
  checked: boolean;
  unavailable: boolean;
  line: string | null;
  offerHere: boolean;
} {
  const checked = on && devices.length > 0;
  const blocked = blockedWords(device);
  if (checked) {
    const elsewhere = devices.some((d) => d.current)
      ? null
      : devices.length === 1
        ? "Goes to your other device, not this one."
        : `Goes to your ${devices.length} other devices, not this one.`;
    const behind = elmsBehind
      ? "Only your own tasks until ELMS syncs again."
      : null;
    return {
      checked,
      unavailable: false,
      line: [elsewhere, behind].filter(Boolean).join(" ") || null,
      offerHere: elsewhere !== null && device !== null && blocked === null,
    };
  }
  // With another device to send to, this browser's no doesn't matter.
  const unavailable = devices.length === 0 && blocked !== null;
  return {
    checked,
    unavailable,
    line: unavailable ? blocked : null,
    offerHere: false,
  };
}

/** The panel's reminder switch; nothing where push is off. */
export function Reminder() {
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
  const [problem, setProblem] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  // Nothing to say until both are in: a guess would be a promise.
  if (!pushOn || !settings.data || !devices.data) return null;
  const current = settings.data.settings;
  const on = channelOn(current, "todo-due", "push");
  const { checked, unavailable, line, offerHere } = reminderState({
    on,
    devices: devices.data,
    device,
    elmsBehind: feed !== null && !elmsTrusted(feed, now),
  });
  const here = devices.data.some((d) => d.current);
  const change = async (next: boolean) => {
    setProblem(null);
    save.reset();
    if (next !== on)
      save.mutate(withChannel(current, "todo-due", "push", next));
    // The browser's prompt needs this very press.
    if (!next || here || blockedWords(device) !== null || !publicKey) return;
    setWorking(true);
    try {
      const result = await turnOnHere(publicKey);
      if (result !== "on") setProblem(TURN_ON_WORDS[result]);
      await client.invalidateQueries({ queryKey: settingsKeys.devices });
    } finally {
      setWorking(false);
    }
  };
  const words = problem ?? (save.isError ? NOT_SAVED : line);
  return (
    <div className="px-4 py-3">
      <Switch
        checked={checked || working}
        unavailable={unavailable}
        aria-describedby={words ? "todo-reminder-line" : undefined}
        onCheckedChange={(next) => void change(next)}
        className="hit w-full text-sm max-md:min-h-8"
      >
        <span className="min-w-0 flex-1">Remind me the evening before</span>
      </Switch>
      {words ? (
        <p
          id="todo-reminder-line"
          role="status"
          className="mt-1 text-muted text-xs"
        >
          {words}
        </p>
      ) : null}
      {offerHere && publicKey ? (
        <Button
          size="sm"
          variant="outline"
          className="mt-2"
          disabled={working}
          onClick={() => void change(true)}
        >
          {working ? "Turning on…" : "Turn on here"}
        </Button>
      ) : null}
    </div>
  );
}
