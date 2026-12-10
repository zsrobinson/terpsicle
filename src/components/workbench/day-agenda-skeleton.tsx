import { cn } from "cn";
import { RADIUS } from "~/ui/radius";
import { Skeleton } from "~/ui/skeleton";

// Shared, not the calendar's: the scheduler's loading frame draws it on a phone
// before the calendar's code arrives (~/features/site/route-states), and that
// frame loads on every route, where no scheduler module may (check-bundle).

/**
 * The day while the plan loads, in the day's own shape: its day picker and
 * view switch, then classes' cards. A phone's first paint is the layout it
 * keeps, so the week's grid never draws first and gives way to this.
 */
export function DayAgendaSkeleton({ weekFits }: { weekFits: boolean }) {
  return (
    <section
      role="status"
      aria-label="Loading your classes"
      data-agenda-skeleton=""
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="flex shrink-0 items-center gap-2 px-3 pt-2 pb-2">
        <Skeleton className={cn("h-10 min-w-0 flex-1", RADIUS.control)} />
        {weekFits ? (
          <Skeleton
            className={cn(
              // Day and Week: words, or two icons on a small phone.
              "h-10 w-28 shrink-0 max-[419.98px]:w-[74px]",
              RADIUS.control,
            )}
          />
        ) : null}
      </div>
      <div aria-hidden="true" className="flex flex-col gap-2 px-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex gap-2">
            <span className="flex w-12 shrink-0 flex-col items-end gap-1 pt-2">
              <Skeleton className="h-3.5 w-9" />
              <Skeleton className="h-2.5 w-5" />
            </span>
            <Skeleton className={cn("h-16 min-w-0 flex-1", RADIUS.rowMulti)} />
          </div>
        ))}
      </div>
    </section>
  );
}
