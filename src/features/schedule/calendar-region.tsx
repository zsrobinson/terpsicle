import { memo } from "react";
import { Calendar } from "~/features/calendar/calendar";

// The calendar's place in the shell: always visible on desktop, above the
// drawer on phones. The calendar itself lives in src/features/calendar.
// Memoized, as are the rail and the sidebar: each reads what it draws, so the
// shell's own state (a shared link, plans read) never draws them again.
export const CalendarRegion = memo(function CalendarRegion() {
  return <Calendar />;
});
