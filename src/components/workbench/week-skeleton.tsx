import { cn } from "cn";
import { PANEL_HEADER_HEIGHT } from "~/ui/page-header";

// Shared, not the calendar's, for the same reason as the day's skeleton
// (./day-agenda-skeleton): the scheduler's loading frame draws it.

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];

/**
 * A phone's week before the calendar's code arrives: its day names and its
 * columns, where `WeekFrame` (~/features/calendar/week-frame) draws them.
 * No hour lines: how tall an hour is depends on the schedule, so drawn here
 * they'd move.
 */
export function WeekSkeleton() {
  return (
    <section
      role="status"
      aria-label="Loading your classes"
      data-week-skeleton=""
      className="flex min-h-0 flex-1 flex-col"
    >
      <div
        aria-hidden="true"
        className={cn(COLUMNS, "shrink-0 border-hairline border-b")}
      >
        <span style={{ height: PANEL_HEADER_HEIGHT }} />
        {DAYS.map((day) => (
          <span key={day} className="emph-label flex items-center px-2 text-xs">
            {day}
          </span>
        ))}
      </div>
      <div aria-hidden="true" className={cn(COLUMNS, "min-h-0 flex-1")}>
        <span />
        {DAYS.map((day) => (
          <span key={day} className="border-hairline border-l" />
        ))}
      </div>
    </section>
  );
}

const COLUMNS = "grid grid-cols-[48px_repeat(5,minmax(0,1fr))]";
