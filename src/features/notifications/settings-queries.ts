import {
  mutationOptions,
  type QueryClient,
  queryOptions,
  useMutationState,
  useQueryClient,
} from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { changeSettings } from "~/core/notifications";
import type {
  NotificationSettings,
  NotificationSettingsChange,
  PushDevice,
} from "~/core/schema/notifications";
import { useAccount } from "~/features/auth/account-store";
import { refetchWhenRunSettles } from "~/lib/settle-run";
import { retryApi } from "~/server/fns/api";
import { notificationsApi } from "~/server/fns/notifications";
import { noteToast } from "~/ui/toast";
import { settingsKeys } from "./settings-keys";
import { currentEndpoint } from "./this-device";

export { settingsKeys } from "./settings-keys";

// /settings/notifications' server data (V2.md §6.2, docs/decisions.md "TanStack
// Query for server data and its caching"): the settings, with whether Todo has
// an ELMS feed, and the devices with notifications on. Nothing is persisted,
// and signing out forgets both.
//
// Apart from the bell's keys (./queries): a read in the bell asks for
// everything under `notifications` again, and that mustn't land over a switch
// still saving.

/**
 * How long either counts as current: they change here (each change shows
 * at once) or on another device. Coming back to the tab after this asks
 * again.
 */
export const SETTINGS_STALE_MS = 60_000;

export interface SettingsAnswer {
  settings: NotificationSettings;
  /** "Due tomorrow" needs an ELMS feed in Todo (V3.md §4). */
  todoConnected: boolean;
  /** While a save is on its way: what the server last said it has. */
  saved?: NotificationSettings;
}

/**
 * Shows what the server has, with the saves still to be answered over it: a
 * save that failed goes back, and the ones after it stay.
 */
function showSaved(
  client: QueryClient,
  /** The save just answered, by the context `onMutate` gave it. */
  answered: object | undefined,
  settings?: NotificationSettings,
): void {
  const shown = client.getQueryData<SettingsAnswer>(settingsKeys.settings);
  if (!shown) return;
  const saved = settings ?? shown.saved ?? shown.settings;
  client.setQueryData<SettingsAnswer>(settingsKeys.settings, {
    ...shown,
    saved,
    settings: client
      .getMutationCache()
      .findAll({ mutationKey: settingsKeys.settings, status: "pending" })
      .filter((m) => m.state.context !== answered)
      .reduce(
        (all, m) =>
          // Only `saveSettingsMutation` has this key, and that's its variable.
          changeSettings(all, m.state.variables as NotificationSettingsChange),
        saved,
      ),
  });
}

/**
 * The person's settings. Offline, it says so (after `retryApi`'s tries)
 * rather than waiting to be online, as the page always has.
 */
export function notificationSettingsQuery() {
  return queryOptions({
    queryKey: settingsKeys.settings,
    queryFn: async ({ signal }): Promise<SettingsAnswer> => {
      const answer = await notificationsApi.settings({ signal });
      return {
        settings: answer.settings,
        todoConnected: answer.todoConnected === true,
      };
    },
    staleTime: SETTINGS_STALE_MS,
    retry: retryApi,
    networkMode: "always",
  });
}

/** The devices with notifications on, this one marked `current`. */
export function pushDevicesQuery() {
  return queryOptions({
    queryKey: settingsKeys.devices,
    queryFn: async ({ signal }): Promise<readonly PushDevice[]> => {
      const endpoint = await currentEndpoint();
      const answer = await notificationsApi.devices(
        endpoint ? { endpoint } : {},
        { signal },
      );
      return answer.devices;
    },
    staleTime: SETTINGS_STALE_MS,
    retry: retryApi,
    networkMode: "always",
  });
}

/**
 * Saving the settings: shown at once, and put back if the server didn't take
 * it. A save sends only what changed; saves run one at a time, in the order
 * they were made (`scope`), so the last press of a switch wins. Once the last
 * has settled, the settings are asked for again. Offline, it fails at once
 * rather than waiting.
 */
export function saveSettingsMutation() {
  return mutationOptions({
    mutationKey: settingsKeys.settings,
    scope: { id: "notification-settings" },
    networkMode: "always",
    mutationFn: (change: NotificationSettingsChange) =>
      notificationsApi.setSettings({ settings: change }),
    onMutate: (change, { client }) => {
      // An answer on its way would land over the change. Cancelling puts
      // the query back as it was before that fetch, there and then, so the
      // change can show in the same tick as the click, without waiting.
      void client.cancelQueries({ queryKey: settingsKeys.settings });
      const before = client.getQueryData<SettingsAnswer>(settingsKeys.settings);
      if (before)
        client.setQueryData<SettingsAnswer>(settingsKeys.settings, {
          ...before,
          saved: before.saved ?? before.settings,
          settings: changeSettings(before.settings, change),
        });
      return { change };
    },
    onSuccess: (answer, _change, context, { client }) =>
      showSaved(client, context, answer.settings),
    onError: (_error, _change, context, { client }) =>
      showSaved(client, context),
    onSettled: (_data, _error, _change, _context, { client }) =>
      refetchWhenRunSettles(client, settingsKeys.settings, () => {
        void client.invalidateQueries({ queryKey: settingsKeys.settings });
      }),
  });
}

/** How a removal's Undo window ended. */
export type RemoveDecision =
  /** Undo: nothing is sent. */
  | "undo"
  /** The toast went: the server hears. */
  | "remove"
  /** The page is closing: the server hears, and there's no one to tell. */
  | "closing";

export interface RemoveDevice {
  device: PushDevice;
  /** Settles as Undo's window closes. */
  decided: Promise<RemoveDecision>;
  /** Undo, as its toast does; nothing once the server has been asked. */
  undo: () => void;
}

/**
 * Removing a device: pending from the click, so the row is gone from every list
 * at once (`useRemovingDevices`), over whatever a refresh brings back. The
 * server hears once Undo's toast has gone, or as the page closes; Undo sends
 * nothing. A failure brings the row back, and says so.
 */
export function removeDeviceMutation() {
  return mutationOptions({
    mutationKey: settingsKeys.remove,
    networkMode: "always",
    mutationFn: async ({ device, decided }: RemoveDevice): Promise<boolean> => {
      const decision = await decided;
      if (decision === "undo") return false;
      // Closing the page doesn't stop it: not now, nor in the moment after
      // the toast has gone.
      const fetcher: typeof fetch = (input, init) =>
        fetch(input, { ...init, keepalive: true });
      await notificationsApi.remove({ id: device.id }, { fetcher });
      return true;
    },
    onSuccess: async (removed, { device }, _context, { client }) => {
      if (!removed) return;
      // A list on its way may still have it.
      await client.cancelQueries({ queryKey: settingsKeys.devices });
      client.setQueryData<readonly PushDevice[]>(settingsKeys.devices, (list) =>
        list?.filter((d) => d.id !== device.id),
      );
    },
    onError: async (_error, { device, decided }) => {
      // A closed page has no one to tell.
      if ((await decided) === "closing") return;
      noteToast(
        `Couldn't remove ${device.label ?? "a device"}. Check your connection and try again.`,
      );
    },
  });
}

/**
 * Undoes this device's removal while Undo's window is open: turning
 * notifications on here again means keeping it, and the removal would
 * otherwise be sent after it and take it off again.
 */
export function keepThisDevice(client: QueryClient): void {
  for (const mutation of client
    .getMutationCache()
    .findAll({ mutationKey: settingsKeys.remove, status: "pending" })) {
    // The only mutations under this key are `removeDeviceMutation`'s.
    const removal = mutation.state.variables as RemoveDevice | undefined;
    if (removal?.device.current) removal.undo();
  }
}

/** The devices being removed: hidden from every list until it's settled. */
export function useRemovingDevices(): ReadonlySet<string> {
  const ids = useMutationState({
    filters: { mutationKey: settingsKeys.remove, status: "pending" },
    // The only mutations under this key are `removeDeviceMutation`'s.
    select: (mutation) =>
      (mutation.state.variables as RemoveDevice | undefined)?.device.id,
  });
  // The same array until the ids change (Query compares them deeply).
  return useMemo(
    () => new Set(ids.filter((id): id is string => id !== undefined)),
    [ids],
  );
}

/** Forgets everything here (signing out). */
export function forgetNotificationSettings(client: QueryClient): void {
  client.removeQueries({ queryKey: settingsKeys.all });
}

/**
 * Forgets the settings and devices once no one is signed in, so they're
 * not kept in memory for whoever signs in next.
 */
export function useForgetSettingsOnSignOut(): void {
  const client = useQueryClient();
  const signedOut = useAccount((s) => s.status === "signed-out");
  useEffect(() => {
    if (signedOut) forgetNotificationSettings(client);
  }, [signedOut, client]);
}
