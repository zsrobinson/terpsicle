import { useMutation } from "@tanstack/react-query";
import { cn } from "cn";
import { Bell } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import type { SectionKey, TermId } from "~/core/schema";
import {
  rememberPendingWatch,
  stopWatchingMutation,
  useSeatWatch,
  watchSeatMutation,
} from "~/features/alerts/seat-watches";
import { currentPath, GoogleSignIn } from "~/features/auth/sign-in-panel";
import { useSeatWatchList } from "~/state/query/seat-watches";
import { Button } from "~/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "~/ui/popover";
import { RADIUS } from "~/ui/radius";
import { SwapIcon, SwapText } from "~/ui/swap";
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

const WatchExplainer = lazy(() =>
  import("./watch-explainer").then((m) => ({ default: m.WatchExplainer })),
);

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
        <SwapIcon state={watching ? "on" : "off"}>
          <BellIcon filled={watching} />
        </SwapIcon>
        <SwapText>{words}</SwapText>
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
          "flex shrink-0 items-center justify-center gap-1 transition-colors hover:bg-hover",
          RADIUS.control,
          compact ? "h-6" : "h-7",
          // On, the one control also says so: no second "Watching" mark.
          watching
            ? "px-1.5 text-fg text-xs"
            : cn("text-muted hover:text-fg", compact ? "w-6" : "w-7"),
        )}
      >
        <SwapIcon state={watching ? "on" : "off"}>
          <BellIcon filled={watching} />
        </SwapIcon>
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
          <div className="font-medium text-sm">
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
          <p className="mt-1 mb-3 text-muted text-xs">
            Sign in to watch for a seat. We'll email the address you sign in
            with when one opens, and you'll be watching as soon as you're back.
          </p>
          <GoogleSignIn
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
          <Suspense fallback={null}>
            <WatchExplainer
              label={label}
              full={full}
              onWatch={() => {
                setExplaining(false);
                watch.mutate({ termId, sectionKey });
              }}
            />
          </Suspense>
        </PopoverContent>
      </Popover>
    );

  return <WithTooltip label={tooltip}>{trigger}</WithTooltip>;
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
