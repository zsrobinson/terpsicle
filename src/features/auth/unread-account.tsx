import { UNREAD_ACCOUNT, useSyncStatus } from "~/features/sync/status";
import { InlineError } from "~/ui/inline-error";

/**
 * In place of "you have none", on a device that couldn't read the account the
 * first time (`useUnreadAccount`).
 */
export function UnreadAccount() {
  const syncNow = useSyncStatus((s) => s.syncNow);
  return (
    <InlineError
      message={UNREAD_ACCOUNT}
      onRetry={syncNow ?? undefined}
      retryTooltip="Load them again"
    />
  );
}
