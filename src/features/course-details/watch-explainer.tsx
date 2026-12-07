import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Bell } from "lucide-react";
import { useAccount } from "~/features/auth/account-store";
import { notificationSettingsQuery } from "~/features/notifications/settings-queries";
import { Button } from "~/ui/button";
import { WithTooltip } from "~/ui/tooltip";

// Its own chunk (seat-bell.tsx loads it on the term's first watch): the
// notification settings it reads pull in Notifications' client, which pages
// load only when they need it (scripts/check-bundle.ts).

/**
 * What a watch does, said once a term before the first one starts: when it
 * alerts, how (the address it emails, and notifications where they're on),
 * and where to stop it or change that.
 */
export function WatchExplainer({
  label,
  full,
  onWatch,
}: {
  label: string;
  full: boolean;
  onWatch: () => void;
}) {
  const email = useAccount((s) => s.user?.email ?? null);
  const settings = useQuery(notificationSettingsQuery()).data?.settings;
  // Until the settings answer, the defaults: both on.
  const channels = settings?.seatOpen ?? { push: true, email: true };
  return (
    <div className="text-sm">
      <div className="font-medium text-base">
        {full ? (
          <>
            Find out when <span className="ident">{label}</span> has a seat
          </>
        ) : (
          <>
            Find out if <span className="ident">{label}</span> fills and a seat
            opens again
          </>
        )}
      </div>
      <p className="mt-1 text-muted" data-testid="watch-explainer-how">
        {channels.email && email ? (
          <>
            We'll email <span className="text-fg">{email}</span>
            {channels.push
              ? " and notify your devices with notifications on"
              : ""}{" "}
            when a seat opens.
          </>
        ) : channels.push ? (
          <>
            Seat emails are off, so we'll notify your devices with notifications
            on when a seat opens.
          </>
        ) : (
          <>
            Seat emails and notifications are both off, so turn one on to hear
            when a seat opens.
          </>
        )}
      </p>
      <p className="mt-1 text-muted">
        Seats go fast, so register right away. We check Testudo every few
        minutes, and a watch ends with the term. Stop it anytime from this bell.
      </p>
      <div className="mt-3 flex items-center justify-between gap-3">
        <WithTooltip label="Choose how seat alerts reach you">
          <Link
            to="/settings/notifications"
            className="text-muted underline underline-offset-2 hover:text-fg max-md:min-h-11"
          >
            Change how
          </Link>
        </WithTooltip>
        <WithTooltip label={`Start watching ${label}`}>
          <Button size="sm" onClick={onWatch}>
            <Bell size={14} aria-hidden="true" />
            Watch for a seat
          </Button>
        </WithTooltip>
      </div>
    </div>
  );
}
