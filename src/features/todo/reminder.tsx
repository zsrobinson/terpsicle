import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Bell, BellOff } from "lucide-react";
import { useEffect, useState } from "react";
import { SectionHeader } from "~/components/panel";
import { channelOn } from "~/core/notifications";
import type { PushDevice } from "~/core/schema/notifications";
import { useAccount } from "~/features/auth/account-store";
import {
  notificationSettingsQuery,
  pushDevicesQuery,
} from "~/features/notifications/settings-queries";
import {
  notificationPermission,
  type PushSupport,
  pushSupport,
} from "~/features/notifications/this-device";
import { ListRow } from "~/ui/list-row";
import { WithTooltip } from "~/ui/tooltip";

// What "Due tomorrow" will do, where the deadlines are (V3.md §4): on or
// off, when, and which devices get it, in words. The switch lives in one
// place, Settings (docs/DESIGN.md §5, "If a thing could live in two places,
// it lives in one"); this says what it'll do and links there, so a student
// can trust the reminder, or see why it won't come.

export const NOTIFICATION_SETTINGS_PATH = "/settings/notifications";

/** What this browser can do about notifications, read after mount. */
function useThisDevice(): {
  support: PushSupport;
  permission: NotificationPermission;
} | null {
  const [device, setDevice] = useState<{
    support: PushSupport;
    permission: NotificationPermission;
  } | null>(null);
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

/**
 * The reminder's state in one line: off; on and where it goes; or on with
 * nowhere to go, and why this device isn't one.
 */
export function reminderWords({
  on,
  devices,
  device,
}: {
  on: boolean;
  devices: readonly PushDevice[];
  device: { support: PushSupport; permission: NotificationPermission } | null;
}): string {
  if (!on) return "Off. Turn it on to hear about tomorrow's deadlines at 6pm.";
  if (devices.length > 0)
    return `At 6pm the evening before, ${devicesWords(devices)}.`;
  if (device?.support === "ios-home-screen")
    return "On, but no device gets notifications yet. On iPhone, add Terpsicle to your Home Screen first.";
  if (device?.permission === "denied")
    return "On, but your browser blocks notifications for Terpsicle. Allow them in its site settings.";
  return "On, but no device gets notifications yet.";
}

/** The sidebar's Reminder section; nothing where push is off. */
export function ReminderSection() {
  const pushOn = useAccount((s) => s.flags.push);
  const settings = useQuery({
    ...notificationSettingsQuery(),
    enabled: pushOn,
  });
  const devices = useQuery({ ...pushDevicesQuery(), enabled: pushOn });
  const device = useThisDevice();
  // Nothing to say until both are in: a guess would be a promise.
  if (!pushOn || !settings.data || !devices.data) return null;
  const on = channelOn(settings.data.settings, "todo-due", "push");
  const Icon = on && devices.data.length > 0 ? Bell : BellOff;
  return (
    <section aria-label="Reminder">
      <SectionHeader level={2} title="Reminder" />
      <ListRow
        as="div"
        align="start"
        lead={
          <Icon
            size={15}
            strokeWidth={1.75}
            aria-hidden="true"
            className="mt-0.5 text-muted"
          />
        }
        secondary={reminderWords({ on, devices: devices.data, device })}
        action={
          <WithTooltip label="Change reminders and devices in Settings">
            <Link
              to={NOTIFICATION_SETTINGS_PATH}
              className="emph-secondary text-sm underline decoration-hairline-strong underline-offset-2 hover:text-fg hover:decoration-fg"
            >
              Settings
            </Link>
          </WithTooltip>
        }
        className="py-3"
      >
        <span className="emph-label text-sm">Due tomorrow</span>
      </ListRow>
    </section>
  );
}
