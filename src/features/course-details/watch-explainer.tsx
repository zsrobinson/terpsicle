import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { Bell } from "lucide-react";
import { useAccount } from "~/features/auth/account-store";
import { notificationSettingsQuery } from "~/features/notifications/settings-queries";
import { Button } from "~/ui/button";
import { WithTooltip } from "~/ui/tooltip";
import { WatchHeadline } from "./watch-words";

// Its own chunk (seat-bell.tsx loads it on the term's first watch): the
// notification settings it reads pull in Notifications' client, which pages
// load only when they need it (scripts/check-bundle.ts).

/**
 * What a watch does, said once a term before the first one starts: when it
 * speaks up, how (the address it emails, and notifications where they're on),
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
  return (
    <div className="text-xs">
      <WatchHeadline label={label} full={full} />
      <WatchHow full={full} className="mt-1" />
      <div className="mt-3 flex items-center justify-between gap-3">
        <WithTooltip label="Choose how we let you know">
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

/**
 * What a watch does: the words, under the bell popover's headline, or in a
 * phone's sheet, whose title and row have said which section.
 */
export function WatchHow({
  full,
  className,
}: {
  full: boolean;
  className?: string;
}) {
  const email = useAccount((s) => s.user?.email ?? null);
  const settings = useQuery(notificationSettingsQuery()).data?.settings;
  // Until the settings answer, the defaults: both on.
  const channels = settings?.seatOpen ?? { push: true, email: true };
  const when = full
    ? "when a seat opens"
    : "if it fills and a seat opens again";
  return (
    <div className={cn("text-muted", className)}>
      <p data-testid="watch-explainer-how">
        {channels.email && email ? (
          <>
            We'll email <span className="text-fg">{email}</span>
            {channels.push
              ? " and notify your devices with notifications on"
              : ""}{" "}
            {when}.
          </>
        ) : channels.push ? (
          <>
            Seat emails are off, so we'll notify your devices with notifications
            on {when}.
          </>
        ) : (
          <>
            Seat emails and notifications are both off, so turn one on to hear{" "}
            {when}.
          </>
        )}
      </p>
      <p className="mt-1">
        Seats go fast, so register right away. We check Testudo every few
        minutes, and a watch ends with the term. Stop it here anytime.
      </p>
    </div>
  );
}
