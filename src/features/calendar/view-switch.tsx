import { cn } from "cn";
import { CalendarDays, List } from "lucide-react";
import type { ReactNode } from "react";
import { useUi } from "~/state/ui-store";
import { SegmentedControl } from "~/ui/segmented-control";

// In the phone drawer's corner (~/features/schedule/mobile-drawer), the same
// place in the day's list and the week's grid: its own small module, so the
// drawer doesn't load the calendar's.

/** The phone calendar's view switch: Day (the default) or Week. */
export function CalendarViewSwitch({
  controls,
  className,
}: {
  /** The calendar's id, when the switch is outside it (the drawer). */
  controls?: string;
  className?: string;
}) {
  const view = useUi((s) => s.calendarView);
  const setView = useUi((s) => s.setCalendarView);
  return (
    <SegmentedControl
      label="Calendar view"
      controls={controls}
      value={view}
      onValueChange={setView}
      // On a small phone, icons: the five days need the room beside them
      // (the days scrolled sideways at 375 and 390).
      options={[
        {
          value: "day",
          label: <Narrow words="Day" icon={<List aria-hidden="true" />} />,
          ariaLabel: "Day",
          hint: "One day's classes, in order",
        },
        {
          value: "week",
          label: (
            <Narrow words="Week" icon={<CalendarDays aria-hidden="true" />} />
          ),
          ariaLabel: "Week",
          hint: "The whole week on a grid",
        },
      ]}
      // Its icons need no more than Rhea's own tab padding.
      className={cn("max-[419.98px]:[&_button]:px-2", className)}
    />
  );
}

/** Words, or an icon in their place below 420px. */
function Narrow({ words, icon }: { words: string; icon: ReactNode }) {
  return (
    <>
      <span className="max-[419.98px]:hidden">{words}</span>
      <span className="flex min-[420px]:hidden">{icon}</span>
    </>
  );
}
