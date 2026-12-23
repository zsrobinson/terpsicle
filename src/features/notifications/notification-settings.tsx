import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { type ReactNode, useEffect, useState } from "react";
import { IntegrationLabel } from "~/components/brand/integration-label";
import {
  channelChange,
  channelOn,
  NOTIFICATION_CHANNELS,
} from "~/core/notifications";
import {
  type Channel,
  DEFAULT_NOTIFICATION_SETTINGS,
  type NotificationSettings,
  type NotificationSettingsChange,
  type NotificationType,
  type PushDevice,
} from "~/core/schema/notifications";
import { useAccount } from "~/features/auth/account-store";
import { InstallAppSetting } from "~/features/pwa/install-setting";
import { track } from "~/lib/analytics";
import type { MarkId } from "~/lib/brand/marks";
import { ApiCallError } from "~/server/fns/api";
import { notificationsApi } from "~/server/fns/notifications";
import { Button } from "~/ui/button";
import { InlineError } from "~/ui/inline-error";
import { ListRow } from "~/ui/list-row";
import { PageSection } from "~/ui/page-section";
import { RADIUS } from "~/ui/radius";
import { RowSkeleton, Skeleton } from "~/ui/skeleton";
import { Switch } from "~/ui/switch";
import { dismissToast, undoToast } from "~/ui/toast";
import { WithTooltip } from "~/ui/tooltip";
import {
  keepThisDevice,
  notificationSettingsQuery,
  pushDevicesQuery,
  type RemoveDecision,
  removeDeviceMutation,
  saveSettingsMutation,
  settingsKeys,
  useRemovingDevices,
} from "./settings-queries";
import {
  notificationPermission,
  type PushSupport,
  pushSupport,
  type TurnOnResult,
  turnOffHere,
  turnOnHere,
} from "./this-device";

// /settings/notifications (V2.md §6.2, §6.7): the switches grouped by product,
// in two columns, Notification and Email, then "When and how", then this device
// and the devices with notifications on. Loaded only for someone signed in. The
// settings and the devices are queries, and saving and removing are mutations
// over them (./settings-queries).

type Product = Extract<MarkId, "schedule" | "chat" | "todo">;

interface TypeRow {
  type: NotificationType;
  product: Product;
  title: string;
  detail: string;
  /**
   * What the Email column says for a type with no email switch: its email
   * comes in the digest, or it has none.
   */
  noEmail?: "digest";
  /**
   * Whether anything sends this type yet. Rows stay visible and quiet until
   * their feature calls `notify` (src/server/notifications/notify.ts).
   */
  sending: boolean;
}

export const TYPE_ROWS: readonly TypeRow[] = [
  {
    type: "seat-open",
    product: "schedule",
    title: "Seat openings",
    detail: "When a section you're watching gets an open seat.",
    sending: true,
  },
  {
    type: "chat-mention",
    product: "chat",
    title: "Mentions",
    detail: "When a classmate mentions you.",
    noEmail: "digest",
    sending: true,
  },
  {
    type: "chat-reply",
    product: "chat",
    title: "Replies to your messages",
    detail: "Muting a room stops these too.",
    noEmail: "digest",
    sending: true,
  },
  {
    type: "chat-digest",
    product: "chat",
    title: "Daily digest",
    detail: "Once a day, an email of mentions and replies you haven't read.",
    sending: true,
  },
  {
    type: "todo-due",
    product: "todo",
    title: "Due tomorrow",
    detail: "At 6pm, when something is due the next day.",
    sending: true,
  },
];

const PRODUCTS: readonly { id: Product; name: string }[] = [
  { id: "schedule", name: "Schedule" },
  { id: "chat", name: "Chat" },
  { id: "todo", name: "Todo" },
];

const CHANNEL_WORDS: Record<Channel, string> = {
  push: "Notification",
  email: "Email",
};

/** "Sep 26" in the reader's time zone. */
export function addedOn(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

const TURN_ON_WORDS: Record<Exclude<TurnOnResult, "on">, string | null> = {
  denied:
    "Your browser blocked notifications for Terpsicle. Allow them in its site settings, then try again.",
  dismissed: null,
  "no-service-worker":
    "Notifications only work on terpsicle.com. If you're there, try again in a moment.",
  unsupported: "This browser can't get notifications from Terpsicle.",
  "off-here": "Notifications are turned off on Terpsicle for now.",
  failed:
    "Couldn't turn on notifications. Check your connection and try again.",
};

const TRY_AGAIN =
  "That didn't go through. Check your connection and try again.";

export function NotificationSettingsSection() {
  const pushOn = useAccount((s) => s.flags.push);
  const publicKey = useAccount((s) => s.pushPublicKey);
  const client = useQueryClient();
  const settingsQuery = useQuery(notificationSettingsQuery());
  const devicesQuery = useQuery(pushDevicesQuery());
  // Devices removed but still in Undo's window: hidden from every list,
  // whatever a refresh brings back, until the server hears or Undo.
  const removing = useRemovingDevices();
  const answer = settingsQuery.data;
  const devices = devicesQuery.data;

  const unloaded = [settingsQuery, devicesQuery].filter(
    (query) => query.data === undefined && query.isError,
  );
  if (unloaded.length > 0)
    return (
      <InlineError
        message="Couldn't load your notification settings. Check your connection and try again."
        retrying={unloaded.some((query) => query.isFetching)}
        onRetry={() => {
          for (const query of unloaded) void query.refetch();
        }}
      />
    );
  if (!answer || !devices) return <NotificationSettingsLoading />;

  const { settings } = answer;
  const shown = devices.filter((d) => !removing.has(d.id));
  const refreshDevices = () =>
    client.invalidateQueries({ queryKey: settingsKeys.devices });

  return (
    <>
      {PRODUCTS.map((product, i) => (
        <ProductRows
          key={product.id}
          product={product}
          columns={i === 0}
          settings={settings}
          pushOn={pushOn}
        />
      ))}
      <WhenAndHow settings={settings} pushOn={pushOn} />
      {pushOn && publicKey ? (
        <ThisDevice
          publicKey={publicKey}
          devices={shown}
          onChanged={refreshDevices}
        />
      ) : (
        <PageSection size="reading" title="This device">
          <p className="text-muted">
            Notifications on your phone and computer are coming soon.
          </p>
        </PageSection>
      )}
      {pushOn ? <Devices devices={shown} /> : null}
    </>
  );
}

/**
 * The section while your settings are on their way: every row as it will be,
 * its switches still loading, so the values fill in without moving anything.
 * The words follow the defaults, which most people keep.
 */
export function NotificationSettingsLoading() {
  const pushOn = useAccount((s) => s.flags.push);
  return (
    <>
      {PRODUCTS.map((product, i) => (
        <ProductRows
          key={product.id}
          product={product}
          columns={i === 0}
          settings={DEFAULT_NOTIFICATION_SETTINGS}
          pending
          pushOn={pushOn}
        />
      ))}
      <WhenAndHow
        settings={DEFAULT_NOTIFICATION_SETTINGS}
        pending
        pushOn={pushOn}
      />
      <PageSection size="reading" title="This device">
        <RowSkeleton rows={1} inset={false} label="Loading this device" />
      </PageSection>
    </>
  );
}

/**
 * Saves a change (`saveSettingsMutation`): it shows at once, and goes back
 * with a line saying so when the server didn't take it. One per group of
 * switches, so the line shows by the switch that failed.
 */
function useSave() {
  const { mutateAsync } = useMutation(saveSettingsMutation());
  // Each save's own failure: `isError` is only the last one's, and an earlier
  // switch that goes back has to say so too.
  const [failed, setFailed] = useState(false);
  return {
    error: failed ? TRY_AGAIN : null,
    save: (change: NotificationSettingsChange) => {
      setFailed(false);
      mutateAsync(change).catch(() => setFailed(true));
    },
  };
}

/** The two columns' width: a switch, or a short word, centered in each. */
const COLUMNS =
  "grid grid-cols-[4.5rem_4.5rem] items-center gap-2 sm:grid-cols-[6rem_6rem]";

// Narrower than 21rem (in rem, so large text counts), a row's words would
// be a word a line beside the two columns: each row stacks instead, its
// switches under its words, each with its column's word beside it. The
// classes are written out whole (`@max-[21rem]:…`) for Tailwind to find.

/** "Notification" and "Email" over the switch columns, while they're columns. */
function ColumnHeads() {
  return (
    <div
      aria-hidden="true"
      className={cn(COLUMNS, "text-center @max-[21rem]:hidden")}
    >
      <span>{CHANNEL_WORDS.push}</span>
      <span>{CHANNEL_WORDS.email}</span>
    </div>
  );
}

/** A switch's cell: its column's word beside it once the row has stacked. */
function Cell({
  channel,
  children,
}: {
  channel: Channel;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center justify-center gap-2 @max-[21rem]:justify-start">
      {/* The switch is named for its column already. */}
      <span
        aria-hidden="true"
        className="hidden text-muted @max-[21rem]:inline"
      >
        {CHANNEL_WORDS[channel]}
      </span>
      {children}
    </div>
  );
}

/** One row of switches: the words at the left, a cell per column. */
function SettingRow({
  title,
  detail,
  push,
  email,
}: {
  title: string;
  detail: ReactNode;
  push: ReactNode;
  email?: ReactNode;
}) {
  return (
    <li className="flex items-start gap-3 border-hairline border-b py-2 last:border-b-0 @max-[21rem]:flex-col @max-[21rem]:gap-2">
      <div className="min-w-0 flex-1">
        <div className="font-medium">{title}</div>
        <div className="emph-secondary mt-0.5 text-xs">{detail}</div>
      </div>
      <div
        className={cn(
          COLUMNS,
          "shrink-0 @max-[21rem]:flex @max-[21rem]:flex-wrap @max-[21rem]:gap-x-6",
        )}
      >
        <Cell channel="push">{push}</Cell>
        <Cell channel="email">{email}</Cell>
      </div>
    </li>
  );
}

/** A channel a type doesn't have: a quiet word, or a dash. */
function NoChannel({ words }: { words: string | null }) {
  return words ? (
    <span className="text-center text-muted text-xs">{words}</span>
  ) : (
    <span className="text-muted text-xs">
      <span aria-hidden="true">—</span>
      <span className="sr-only">None</span>
    </span>
  );
}

/** What seat openings do in quiet hours, after their detail. */
function seatQuietWords(settings: NotificationSettings): string {
  if (!settings.quietHours.on) return "";
  return settings.seatThroughQuiet
    ? " Comes through quiet hours."
    : " Waits for 8am in quiet hours.";
}

function ProductRows({
  product,
  columns,
  settings,
  pending = false,
  pushOn,
}: {
  product: { id: Product; name: string };
  /** The first group carries the columns' names. */
  columns: boolean;
  settings: NotificationSettings;
  /** The settings are still loading: their switches wait. */
  pending?: boolean;
  pushOn: boolean;
}) {
  const { error, save } = useSave();
  const rows = TYPE_ROWS.filter((row) => row.product === product.id);
  return (
    <PageSection
      size="reading"
      className="@container"
      title={
        <IntegrationLabel product={product.id}>{product.name}</IntegrationLabel>
      }
      aside={columns ? <ColumnHeads /> : undefined}
    >
      <ul>
        {rows.map((row) => {
          const cell = (channel: Channel) =>
            NOTIFICATION_CHANNELS[row.type].includes(channel) ? (
              <ChannelSwitch
                row={row}
                channel={channel}
                on={pending ? null : channelOn(settings, row.type, channel)}
                available={row.sending && (channel !== "push" || pushOn)}
                onToggle={(on) => save(channelChange(row.type, channel, on))}
              />
            ) : (
              <NoChannel
                words={
                  channel === "email" && row.noEmail === "digest"
                    ? "In the digest"
                    : null
                }
              />
            );
          return (
            <SettingRow
              key={row.type}
              title={row.title}
              detail={
                <>
                  {row.detail}
                  {row.type === "seat-open" ? seatQuietWords(settings) : null}
                  {!row.sending ? <span> Coming soon.</span> : null}
                </>
              }
              push={cell("push")}
              email={cell("email")}
            />
          );
        })}
      </ul>
      {error ? <InlineError message={error} className="py-0" /> : null}
    </PageSection>
  );
}

/**
 * Quiet hours, seat openings through them, and message text on the lock
 * screen (V2.md §6.7). They shape pushes, so they sit in the Notification
 * column.
 */
function WhenAndHow({
  settings,
  pending = false,
  pushOn,
}: {
  settings: NotificationSettings;
  /** The settings are still loading: their switches wait. */
  pending?: boolean;
  pushOn: boolean;
}) {
  const { error, save } = useSave();
  const quiet = settings.quietHours.on;
  return (
    <PageSection size="reading" title="When and how">
      <ul>
        <SettingRow
          title="Quiet hours, 11pm to 8am"
          detail="Notifications wait and arrive together at 8am."
          push={
            <SettingSwitch
              label="Quiet hours"
              on={pending ? null : quiet}
              available={pushOn}
              tooltip={
                quiet
                  ? "Turn off quiet hours: notifications come any time"
                  : "Turn on quiet hours: notifications wait until 8am"
              }
              onToggle={(on) => save({ quietHours: { on } })}
            />
          }
        />
        <SettingRow
          title="Seat openings come through"
          detail="A seat can be gone by morning, so these don't wait."
          push={
            <SettingSwitch
              label="Seat openings come through quiet hours"
              on={pending ? null : settings.seatThroughQuiet}
              available={pushOn && quiet}
              unavailableWords={
                pushOn ? "Quiet hours are off, so nothing waits" : undefined
              }
              tooltip={
                settings.seatThroughQuiet
                  ? "Hold seat openings until 8am too"
                  : "Let seat openings through quiet hours"
              }
              onToggle={(on) => save({ seatThroughQuiet: on })}
            />
          }
        />
        <SettingRow
          title="Show message text"
          detail={`The message shows on your lock screen. Off, it's just "New mention in CMSC351".`}
          push={
            <SettingSwitch
              label="Show message text"
              on={pending ? null : settings.showText}
              available={pushOn}
              tooltip={
                settings.showText
                  ? "Keep who and what off your lock screen"
                  : "Show who wrote and what they said"
              }
              onToggle={(on) => save({ showText: on })}
            />
          }
        />
      </ul>
      {error ? <InlineError message={error} className="py-0" /> : null}
    </PageSection>
  );
}

/** The kit's switch as a cell: just the track, named for its row. */
const CELL_SWITCH = cn(
  "h-8 justify-center px-2 max-md:h-11 max-md:w-full",
  RADIUS.control,
);

function SettingSwitch({
  label,
  on,
  available,
  unavailableWords = "Coming soon",
  tooltip,
  onToggle,
}: {
  /** The switch's name, for screen readers: the row's words. */
  label: string;
  /** Null while the settings load: a switch-sized placeholder holds its place. */
  on: boolean | null;
  available: boolean;
  /** The tooltip while it can't be switched. */
  unavailableWords?: string | undefined;
  /** The tooltip while it can: what pressing it does. */
  tooltip: string;
  onToggle: (on: boolean) => void;
}) {
  if (on === null)
    return (
      <div className={cn(CELL_SWITCH, "flex items-center")}>
        <Skeleton className={cn("h-5 w-8", RADIUS.control)} />
      </div>
    );
  return (
    <WithTooltip label={available ? tooltip : unavailableWords}>
      <Switch
        checked={on}
        unavailable={!available}
        aria-label={label}
        onCheckedChange={onToggle}
        className={cn(CELL_SWITCH, available && "hover:bg-hover")}
      />
    </WithTooltip>
  );
}

function ChannelSwitch({
  row,
  channel,
  on,
  available,
  onToggle,
}: {
  row: TypeRow;
  channel: Channel;
  on: boolean | null;
  available: boolean;
  onToggle: (on: boolean) => void;
}) {
  const words = CHANNEL_WORDS[channel];
  return (
    <SettingSwitch
      label={`${row.title}: ${words}`}
      on={on}
      available={available}
      tooltip={`${on ? "Turn off" : "Turn on"} ${row.title.toLowerCase()} by ${words.toLowerCase()}`}
      onToggle={onToggle}
    />
  );
}

function ThisDevice({
  publicKey,
  devices,
  onChanged,
}: {
  publicKey: string;
  devices: readonly PushDevice[];
  onChanged: () => Promise<void>;
}) {
  const [support, setSupport] = useState<PushSupport | null>(null);
  const [permission, setPermission] =
    useState<NotificationPermission>("default");
  const [working, setWorking] = useState<"on" | "off" | "test" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const client = useQueryClient();
  const onHere = devices.some((d) => d.current);

  useEffect(() => {
    setSupport(pushSupport());
    setPermission(notificationPermission());
  }, []);

  const turnOn = async () => {
    setWorking("on");
    setMessage(null);
    keepThisDevice(client);
    const result = await turnOnHere(publicKey);
    setPermission(notificationPermission());
    if (result === "on") {
      track("push_enabled", {});
      await onChanged();
    } else setMessage(TURN_ON_WORDS[result]);
    setWorking(null);
  };

  const turnOff = async () => {
    setWorking("off");
    setMessage(null);
    try {
      await turnOffHere();
      track("push_disabled", {});
      await onChanged();
    } catch {
      setMessage(TRY_AGAIN);
    }
    setWorking(null);
  };

  const sendTest = async () => {
    setWorking("test");
    setMessage(null);
    try {
      const result = await notificationsApi.test();
      setMessage(
        result.status === "sent"
          ? `Sent to ${result.devices === 1 ? "1 device" : `${result.devices} devices`}. It should show up in a few seconds.`
          : result.status === "no-devices"
            ? "Turn on notifications on a device first."
            : result.status === "off"
              ? "Notifications are turned off on Terpsicle for now."
              : "It didn't go through. Turn notifications off and on here, then try again.",
      );
      await onChanged();
    } catch (error) {
      setMessage(
        error instanceof ApiCallError && error.reason === "rate-limited"
          ? "That's 10 tests this hour. Try again later."
          : TRY_AGAIN,
      );
    }
    setWorking(null);
  };

  let status: string;
  if (support === "ios-home-screen")
    status =
      "On iPhone, add Terpsicle to your Home Screen first: Share, then Add to Home Screen.";
  else if (support === "unsupported")
    status = "This browser can't get notifications from Terpsicle.";
  else if (onHere) status = "Notifications are on here.";
  else if (permission === "denied")
    status =
      "Your browser blocked notifications for Terpsicle. Allow them in its site settings, then try again.";
  else status = "Notifications are off here.";

  return (
    <PageSection size="reading" title="This device">
      <div>
        <p className={onHere ? "text-fg" : "text-muted"}>{status}</p>
        {devices.length > 0 ? (
          <p className="mt-0.5 text-muted text-xs">
            {devices.length === 1
              ? "1 device in all"
              : `${devices.length} devices in all`}
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        {support === "ok" && !onHere && permission !== "denied" ? (
          <WithTooltip label="Your browser asks first">
            <Button
              variant="outline"
              disabled={working !== null}
              onClick={() => void turnOn()}
            >
              {working === "on"
                ? "Turning on…"
                : "Turn on notifications on this device"}
            </Button>
          </WithTooltip>
        ) : null}
        {onHere ? (
          <WithTooltip label="Stops notifications here. Your other devices keep them.">
            <Button
              variant="outline"
              disabled={working !== null}
              onClick={() => void turnOff()}
            >
              {working === "off" ? "Turning off…" : "Turn off here"}
            </Button>
          </WithTooltip>
        ) : null}
        {devices.length > 0 ? (
          <WithTooltip label="Sends a notification to each of your devices">
            <Button
              variant="outline"
              disabled={working !== null}
              onClick={() => void sendTest()}
            >
              {working === "test" ? "Sending…" : "Send me a test"}
            </Button>
          </WithTooltip>
        ) : null}
      </div>
      {message ? (
        <p role="status" className="text-fg text-xs">
          {message}
        </p>
      ) : null}
      <div className="mt-2">
        <InstallAppSetting />
      </div>
    </PageSection>
  );
}

function Devices({ devices }: { devices: readonly PushDevice[] }) {
  const removeDevice = useMutation(removeDeviceMutation());
  if (devices.length === 0) return null;
  // No confirmation (DESIGN §5): the row goes at once, and the server hears
  // once Undo's toast is gone, or as the page closes (`removeDeviceMutation`).
  const remove = (device: PushDevice) => {
    const toastId = `push-remove-${device.id}`;
    // The first word counts: Undo, the toast going, or the page closing.
    let decide: (decision: RemoveDecision) => void = () => {};
    const decided = new Promise<RemoveDecision>((resolve) => {
      decide = resolve;
    });
    const onHide = () => decide("closing");
    window.addEventListener("pagehide", onHide);
    void decided.then(() => window.removeEventListener("pagehide", onHide));
    const undo = () => {
      decide("undo");
      dismissToast(toastId);
    };
    // The mutation says itself when it couldn't (`removeDeviceMutation`).
    const settled = removeDevice
      .mutateAsync({ device, decided, undo })
      .catch(() => undefined);
    undoToast({
      id: toastId,
      message: `Removed ${device.label ?? "a device"}`,
      description: "It won't get notifications anymore.",
      tooltip: "Put it back",
      onUndo: undo,
      onDone: () => {
        decide("remove");
        return settled;
      },
    });
  };

  return (
    <PageSection size="reading" title="Devices with notifications on">
      <ul>
        {devices.map((device) => (
          <ListRow
            key={device.id}
            as="li"
            className="mx-0 px-0"
            secondary={`Added ${addedOn(device.createdAt)}${device.current ? " · This device" : ""}`}
            action={
              <WithTooltip
                label={`Stops notifications on ${device.label ?? "this device"}`}
              >
                <Button
                  variant="ghost"
                  size="row"
                  onClick={() => remove(device)}
                >
                  Remove
                </Button>
              </WithTooltip>
            }
          >
            <div className="truncate">{device.label ?? "A device"}</div>
          </ListRow>
        ))}
      </ul>
    </PageSection>
  );
}
