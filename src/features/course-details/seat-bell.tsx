import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { Bell } from "lucide-react";
import { useState } from "react";
import type { SectionKey, TermId } from "~/core/schema";
import {
  rememberPendingWatch,
  stopWatchingMutation,
  useSeatWatch,
  watchSeatMutation,
} from "~/features/alerts/seat-watches";
import { useAccount } from "~/features/auth/account-store";
import { currentPath, GoogleButton } from "~/features/auth/sign-in-panel";
import { notificationSettingsQuery } from "~/features/notifications/settings-queries";
import { useSeatWatchList } from "~/state/query/seat-watches";
import { Button } from "~/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "~/ui/popover";
import { WithTooltip } from "~/ui/tooltip";

// Seat watch (SPEC §3.12, V2.md §6.5): "Watch for a seat" (a bell) on a low
// or full section, "Watching" (a filled bell) once it's on. Signed in, a
// click starts or stops it, with Undo in the toast. Signed out, it offers
// sign-in, and the watch starts when the person comes back. The same bell
// sits on the section row (where, on, it also says "Watching", so the row
// needs no second mark) and, as a labelled button, in the full section's
// problem. Hidden while seat alerts are off.
//
// Alerts are rare (a few times a semester), so the first watch of a term
// explains itself before it starts: what it does, the address it emails
// and where to change that. After that, one click, as before.

export function SeatBell({
  termId,
  sectionKey,
  compact = false,
  full = true,
  variant = "icon",
}: {
  termId: TermId;
  sectionKey: SectionKey;
  /** Smaller, so compact rows keep one height with or without a bell. */
  compact?: boolean;
  /**
   * Full now. Alerts go out when a full section gets a seat back, so a low
   * section's bell says it'll email if the section fills and then reopens.
   */
  full?: boolean;
  /** `button`: the bell and its words ("Watch for a seat", "Watching"), for the problem's fix. */
  variant?: "icon" | "button";
}) {
  const state = useSeatWatch(termId, sectionKey);
  const watches = useSeatWatchList();
  const [explaining, setExplaining] = useState(false);
  const watch = useMutation(watchSeatMutation());
  const stop = useMutation(stopWatchingMutation());
  // Shown at once either way; the bell waits for the server's answer.
  const busy = watch.isPending || stop.isPending;
  if (state.kind === "unavailable") return null;

  const label = sectionKey.replace("-", " ");
  const watching = state.kind === "watching";
  const tooltip = watching
    ? `Watching ${label}: we'll let you know when a seat opens. Click to stop.`
    : full
      ? "Watch for a seat: we'll let you know when one opens"
      : "Watch for a seat: we'll let you know if it fills and one opens again";
  const words = watching ? "Watching" : "Watch for a seat";

  const toggle = () => {
    if (watching) stop.mutate({ termId, sectionKey });
    else watch.mutate({ termId, sectionKey });
  };
  // Signed out, or the term's first watch, the popover's trigger handles
  // the click instead.
  const explain =
    state.kind === "none" && !(watches ?? []).some((w) => w.termId === termId);
  const onClick = state.kind === "signed-out" || explain ? undefined : toggle;
  const trigger =
    variant === "button" ? (
      <Button
        variant="outline"
        size="row"
        data-alert={state.kind}
        aria-label={watching ? tooltip : `${words}, ${label}`}
        aria-pressed={state.kind === "signed-out" ? undefined : watching}
        disabled={busy}
        onClick={onClick}
      >
        <BellIcon filled={watching} />
        {words}
      </Button>
    ) : (
      <button
        type="button"
        // A list has many bells: each says which section it's for.
        aria-label={watching ? tooltip : `${tooltip}, ${label}`}
        aria-pressed={state.kind === "signed-out" ? undefined : watching}
        data-alert={state.kind}
        disabled={busy}
        onClick={onClick}
        className={cn(
          "flex shrink-0 items-center justify-center gap-1 rounded-md transition-colors hover:bg-hover",
          compact ? "h-6" : "h-7",
          // On, the one control also says so: no second "Watching" mark.
          watching
            ? "px-1.5 text-fg text-xs"
            : cn("text-muted hover:text-fg", compact ? "w-6" : "w-7"),
        )}
      >
        <BellIcon filled={watching} />
        {watching ? "Watching" : null}
      </button>
    );

  if (state.kind === "signed-out")
    return (
      <Popover>
        <WithTooltip label={tooltip}>
          <PopoverTrigger render={trigger} />
        </WithTooltip>
        <PopoverContent
          className="w-72"
          side="bottom"
          align="end"
          aria-label={`Watch ${label} for a seat`}
        >
          <div className="font-medium text-base">
            {full ? (
              <>
                Find out when <span className="ident">{label}</span> has a seat
              </>
            ) : (
              <>
                Find out if <span className="ident">{label}</span> fills and a
                seat opens again
              </>
            )}
          </div>
          <p className="mt-1 mb-3 text-muted text-sm">
            Sign in to watch for a seat. We'll email the address you sign in
            with when one opens, and you'll be watching as soon as you're back.
          </p>
          <GoogleButton
            returnTo={currentPath()}
            from="seat-watch"
            onStart={() => rememberPendingWatch(termId, sectionKey)}
          />
        </PopoverContent>
      </Popover>
    );

  if (explain || explaining)
    return (
      <Popover open={explaining} onOpenChange={setExplaining}>
        <WithTooltip label={tooltip}>
          <PopoverTrigger render={trigger} />
        </WithTooltip>
        <PopoverContent
          className="w-80"
          side="bottom"
          align="end"
          aria-label={`Watch ${label} for a seat`}
        >
          <WatchExplainer
            label={label}
            full={full}
            onWatch={() => {
              setExplaining(false);
              watch.mutate({ termId, sectionKey });
            }}
          />
        </PopoverContent>
      </Popover>
    );

  return <WithTooltip label={tooltip}>{trigger}</WithTooltip>;
}

/**
 * What a watch does, said once a term before the first one starts: when it
 * alerts, how (the address it emails, and notifications where they're on),
 * and where to stop it or change that.
 */
function WatchExplainer({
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

function BellIcon({ filled }: { filled: boolean }) {
  return (
    <Bell
      size={14}
      aria-hidden="true"
      // Watching is the filled bell.
      fill={filled ? "currentColor" : "none"}
    />
  );
}
