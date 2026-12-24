import { useMutation } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { Bell } from "lucide-react";
import type { SeatWatch, TermId } from "~/core/schema";
import { useKeptFocus } from "~/hooks/use-kept-focus";
import { useSeatWatchList } from "~/state/query/seat-watches";
import { Button } from "~/ui/button";
import { ListRow } from "~/ui/list-row";
import { WithTooltip } from "~/ui/tooltip";
import { sectionLabel, termLabel, watchLocation } from "./labels";
import { stopWatchingMutation } from "./seat-watches";

// "Watching": the sections the signed-in person watches for a seat, in
// Settings › Seat alerts (from the account menu) and in Export. Stop is
// immediate, with Undo in the toast: no dialog (DESIGN §5).

const DAY = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
});

/** "Since Sep 24" or "Last notified Sep 25". */
function since(watch: SeatWatch): string {
  return watch.lastNotifiedAt
    ? `Last notified ${DAY.format(new Date(watch.lastNotifiedAt))}`
    : `Since ${DAY.format(new Date(watch.createdAt))}`;
}

/**
 * The list itself; null until it has loaded. `termId`: the term on screen,
 * whose watches don't repeat its name. Its rows are flush: the list's
 * `className` sets the inset (Register's panel gives it `px-4`).
 */
export function WatchingList({
  termId,
  className,
}: {
  termId?: TermId;
  className?: string;
}) {
  const watches = useSeatWatchList();
  useKeptFocus({ row: "data-seat-watch", target: "button" });
  if (watches === null) return null;
  if (watches.length === 0)
    return (
      <p className={cn("text-muted text-xs", className)}>
        You're not watching any sections. On a full section, choose "Watch for a
        seat" and we'll let you know when one opens.
      </p>
    );
  return (
    <ul className={cn("flex flex-col", className)}>
      {watches.map((watch) => (
        <WatchRow
          key={`${watch.termId}|${watch.sectionKey}`}
          watch={watch}
          showTerm={watch.termId !== termId}
        />
      ))}
    </ul>
  );
}

function WatchRow({
  watch,
  showTerm,
}: {
  watch: SeatWatch;
  showTerm: boolean;
}) {
  const stop = useMutation(stopWatchingMutation());
  const label = sectionLabel(watch.sectionKey);
  return (
    <ListRow
      as="li"
      className="mx-0 px-0"
      data-seat-watch={`${watch.termId}|${watch.sectionKey}`}
      data-testid={`seat-watch-${watch.sectionKey}`}
      lead={
        <Bell
          size={13}
          fill="currentColor"
          className="text-fg"
          aria-hidden="true"
        />
      }
      secondary={`Watching · ${since(watch)}`}
      action={
        <WithTooltip label={`Stop watching ${label}. You can undo this.`}>
          <Button
            variant="ghost"
            size="sm"
            busy={stop.isPending}
            onClick={() =>
              stop.mutate({
                termId: watch.termId,
                sectionKey: watch.sectionKey,
              })
            }
          >
            Stop
          </Button>
        </WithTooltip>
      }
    >
      <div className="flex items-baseline gap-2">
        <WithTooltip label={`Open ${label} in Schedule`}>
          <Link
            {...watchLocation(watch.termId, watch.sectionKey)}
            className="ident font-semibold text-sm text-fg hover:underline"
          >
            {label}
          </Link>
        </WithTooltip>
        {showTerm ? (
          <span className="text-muted text-xs">{termLabel(watch.termId)}</span>
        ) : null}
      </div>
    </ListRow>
  );
}
