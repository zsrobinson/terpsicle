import { cn } from "cn";
import { CalendarDays, List } from "lucide-react";
import type { ReactNode } from "react";
import { useUi } from "~/state/ui-store";
import { SegmentedControl } from "~/ui/segmented-control";
import { usePhoneView } from "./phone-view";

// At the end of the phone drawer's first row (~/features/schedule/
// mobile-drawer), the same place in the day's list and the week's grid: its
// own small module, so the drawer doesn't load the calendar's.

/** The phone calendar's view switch: Day or Week. */
export function CalendarViewSwitch({
  controls,
  onChosen,
  className,
}: {
  /** The calendar's id, when the switch is outside it (the drawer). */
  controls?: string;
  /** After either is chosen: a drawer over the calendar shows it. */
  onChosen?: () => void;
  className?: string;
}) {
  const view = usePhoneView();
  const setView = useUi((s) => s.setCalendarView);
  return (
    <SegmentedControl
      label="Calendar view"
      controls={controls}
      value={view}
      onValueChange={(next) => {
        setView(next);
        onChosen?.();
      }}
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
      // Its icons need no more: the drawer's five tools are beside them.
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
