import { useAccount } from "~/features/auth/account-store";
import {
  SettingsSectionPage,
  SignInFirst,
} from "~/features/settings/section-page";
import { RowSkeleton } from "~/ui/skeleton";
import { SeatWatchesSection } from "./settings-section";

/**
 * `/settings/seat-alerts` (V2.md §6.5), one of Settings' sections: the
 * sections you're watching for a seat, with Stop. Signed in only, where
 * seat alerts are on. Older links to `/settings#watching` land here.
 */
export function SeatAlertsPage() {
  const status = useAccount((s) => s.status);
  const seatAlerts = useAccount((s) => s.flags.seatAlerts);
  return (
    <SettingsSectionPage id="seat-alerts" busy={status === "loading"}>
      {status === "loading" ? (
        <RowSkeleton
          rows={1}
          inset={false}
          label="Loading the sections you're watching"
        />
      ) : status !== "signed-in" ? (
        <SignInFirst
          id="seat-alerts"
          why="Seat alerts go to your account, so sign in to see the sections you're watching."
        />
      ) : seatAlerts ? (
        <SeatWatchesSection />
      ) : (
        <p className="text-muted">Seat alerts aren't available yet.</p>
      )}
    </SettingsSectionPage>
  );
}
