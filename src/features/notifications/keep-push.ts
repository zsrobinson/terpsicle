import { queryOptions } from "@tanstack/react-query";
import type { AccountState } from "~/features/auth/account-store";
import { retryApi } from "~/server/fns/call";
import { settingsKeys } from "./settings-keys";

// Push subscriptions end without anyone turning them off: the browser
// replaces or drops one, or the push service was down for long enough that
// the server stopped sending (V2.md §3.3). So each signed-in load checks once
// that the browser and the account still agree (`keepPushHere`).

/**
 * The check, once a page and account. It runs only where notifications are
 * allowed, so for everyone else its code never loads.
 */
export function keepPushQuery({
  status,
  flags,
  user,
  pushPublicKey,
}: Pick<AccountState, "status" | "flags" | "user" | "pushPublicKey">) {
  return queryOptions({
    queryKey: ["keep-push", user?.id],
    queryFn: async ({ client }) => {
      const { keepPushHere } = await import("./this-device");
      const changed = await keepPushHere(pushPublicKey ?? "");
      if (changed)
        await client.invalidateQueries({ queryKey: settingsKeys.devices });
      return changed;
    },
    enabled:
      status === "signed-in" &&
      flags.push &&
      pushPublicKey !== null &&
      typeof Notification !== "undefined" &&
      Notification.permission === "granted",
    staleTime: Number.POSITIVE_INFINITY,
    retry: retryApi,
  });
}
