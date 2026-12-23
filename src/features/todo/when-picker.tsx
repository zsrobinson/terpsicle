import { cn } from "cn";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import {
  type KeyboardEvent,
  type RefObject,
  useId,
  useRef,
  useState,
} from "react";
import { addDays } from "~/core/ics/dates";
import type { IsoDate } from "~/core/schema";
import { formatMonthYear, formatTime } from "~/core/time";
import {
  dayLabel,
  minutesFromTimeField,
  monthDates,
  shiftMonth,
  shortDayLabel,
  timeFieldFromMinutes,
  todoWindow,
  weekdayShort,
} from "~/core/todo";
import { useEasternLabel } from "~/hooks/use-eastern-label";
import { useIsMobile } from "~/hooks/use-media-query";
import { Button } from "~/ui/button";
import { Input } from "~/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "~/ui/popover";
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";

// When a task is due (./composer): the button says it, "Thu, Dec 24, 3pm",
// and opens a month to pick another day from, with the time under it.

/** How far an arrow key moves in the month. */
const STEPS: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};

/** A month of days, Monday first, one press each. */
function Month({
  selected,
  today,
  day,
  onPick,
}: {
  selected: IsoDate | null;
  today: IsoDate;
  /** The day the keyboard is on. */
  day: RefObject<HTMLButtonElement | null>;
  onPick: (date: IsoDate) => void;
}) {
  // Where the keyboard is; its month is the one shown.
  const [at, setAt] = useState(selected ?? today);
  const grid = useRef<HTMLDivElement>(null);
  // Every day the server takes, though the list asks for fewer at a time.
  const range = todoWindow(today);
  const dates = monthDates(at);
  const onKeyDown = (event: KeyboardEvent) => {
    const step = STEPS[event.key];
    const month = { PageUp: -1, PageDown: 1 }[event.key];
    if (step === undefined && month === undefined) return;
    event.preventDefault();
    const next = step ? addDays(at, step) : shiftMonth(at, month ?? 0);
    if (next < range.from || next > range.to) return;
    setAt(next);
    // After the render that draws its month.
    requestAnimationFrame(() =>
      grid.current
        ?.querySelector<HTMLElement>(`[data-date="${next}"]`)
        ?.focus(),
    );
  };
  const turn = (by: -1 | 1) => {
    const next = shiftMonth(at, by);
    setAt(next < range.from ? range.from : next > range.to ? range.to : next);
  };
  return (
    <div>
      <div className="flex h-8 items-center gap-1 pl-2">
        <p className="flex-1 font-medium text-sm" aria-live="polite">
          {formatMonthYear(at)}
        </p>
        {([-1, 1] as const).map((by) => {
          const words = by < 0 ? "Previous month" : "Next month";
          return (
            <WithTooltip key={by} label={words}>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={words}
                onClick={() => turn(by)}
              >
                {by < 0 ? (
                  <ChevronLeft aria-hidden="true" />
                ) : (
                  <ChevronRight aria-hidden="true" />
                )}
              </Button>
            </WithTooltip>
          );
        })}
      </div>
      <div
        aria-hidden="true"
        className="mt-1 grid grid-cols-7 text-center text-muted text-xs"
      >
        {dates.slice(0, 7).map((date) => (
          <span key={date}>{weekdayShort(date)}</span>
        ))}
      </div>
      {/* biome-ignore lint/a11y/useSemanticElements: a fieldset draws a box; this names a set of buttons */}
      <div
        ref={grid}
        role="group"
        aria-label="Day"
        onKeyDown={onKeyDown}
        className="mt-1 grid grid-cols-7"
      >
        {dates.map((date) => (
          <button
            key={date}
            ref={date === at ? day : undefined}
            type="button"
            data-date={date}
            tabIndex={date === at ? 0 : -1}
            aria-label={
              date === today
                ? `Today, ${shortDayLabel(date)}`
                : dayLabel(date, today)
            }
            aria-pressed={date === selected}
            disabled={date < range.from || date > range.to}
            onClick={() => onPick(date)}
            className={cn(
              "tnum focus-ring flex h-8 items-center justify-center text-sm outline-hidden hover:bg-hover disabled:pointer-events-none disabled:opacity-50 max-md:h-11",
              RADIUS.control,
              date === selected && "bg-hover font-medium",
              date.slice(0, 7) !== at.slice(0, 7) && "text-faint",
            )}
          >
            {date === today ? (
              <span
                className={cn(
                  "flex size-6 items-center justify-center bg-primary font-medium text-primary-fg",
                  RADIUS.dot,
                )}
              >
                {Number(date.slice(8))}
              </span>
            ) : (
              Number(date.slice(8))
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

/** "Thu, Dec 24, 3pm", or "No date". */
export function whenWords(
  date: IsoDate | null,
  time: number | null,
  eastern: boolean,
): string {
  if (date === null) return "No date";
  if (time === null) return shortDayLabel(date);
  return `${shortDayLabel(date)}, ${formatTime(time)}${eastern ? " ET" : ""}`;
}

export function WhenPicker({
  date,
  time,
  today,
  onDate,
  onTime,
  onClear,
  field,
}: {
  date: IsoDate | null;
  time: number | null;
  today: IsoDate;
  onDate: (date: IsoDate) => void;
  /** Null: due any time that day. */
  onTime: (minutes: number | null) => void;
  onClear: () => void;
  /** The words' field, which a pick goes back to, for Enter. */
  field: () => HTMLElement | null;
}) {
  const [open, setOpen] = useState(false);
  const eastern = useEasternLabel();
  const phone = useIsMobile();
  const timeId = useId();
  const day = useRef<HTMLButtonElement>(null);
  const done = () => setOpen(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={`Due: ${whenWords(date, time, eastern)}`}
            className={cn(
              "tnum whitespace-nowrap px-2.5 font-normal",
              date === null && "text-muted",
            )}
          />
        }
      >
        {whenWords(date, time, eastern)}
        <ChevronDown aria-hidden="true" className="text-muted" />
      </PopoverTrigger>
      <PopoverContent
        aria-label="Due"
        className="w-68 p-2 max-md:w-80 max-md:max-w-[calc(100vw-16px)]"
        // On its day, so the arrows go from there.
        initialFocus={day}
        // A phone's keyboard stays down until it's asked for.
        finalFocus={() => (phone ? null : field())}
      >
        <Month
          selected={date}
          today={today}
          day={day}
          onPick={(picked) => {
            onDate(picked);
            done();
          }}
        />
        <div className="mt-2 flex items-center gap-2 border-hairline border-t pt-2 pl-2">
          <label htmlFor={timeId} className="text-muted text-sm">
            Time
          </label>
          <Input
            id={timeId}
            type="time"
            value={timeFieldFromMinutes(time)}
            onChange={(e) => onTime(minutesFromTimeField(e.target.value))}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              // Enter is done here, not the whole form's.
              e.preventDefault();
              done();
            }}
            className="w-auto"
          />
          {date === null ? null : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="ml-auto"
              onClick={() => {
                onClear();
                done();
              }}
            >
              No date
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
