import { useAccount } from "~/features/auth/account-store";
import {
  SettingsSectionPage,
  SignInFirst,
} from "~/features/settings/section-page";
import { RowSkeleton } from "~/ui/skeleton";
import { CalendarFeedSection } from "./calendar-feed";
import { NotificationSettingsSection } from "./notification-settings";
import { useForgetSettingsOnSignOut } from "./settings-queries";

/**
 * `/settings/notifications` (V2.md §6.2), one of Settings' sections. Signed
 * in only. A note page in the site's frame, with Back to Settings.
 */
export function NotificationsPage() {
  useForgetSettingsOnSignOut();
  const status = useAccount((s) => s.status);
  return (
    <SettingsSectionPage
      id="notifications"
      busy={status === "loading"}
      status={
        status === "signed-in"
          ? "Everything also shows in the bell, whatever you turn off here."
          : undefined
      }
    >
      {status === "loading" ? (
        <RowSkeleton
          rows={4}
          inset={false}
          label="Loading your notifications"
        />
      ) : status === "signed-in" ? (
        <>
          <NotificationSettingsSection />
          <CalendarFeedSection />
        </>
      ) : (
        <SignInFirst
          id="notifications"
          why="Notifications go to your account, so sign in to choose them."
        />
      )}
    </SettingsSectionPage>
  );
}
