import { cn } from "cn";
import { Plus } from "lucide-react";
import {
  type ReactElement,
  type ReactNode,
  type RefObject,
  useRef,
  useState,
} from "react";
import type { IsoDate, TodoItem } from "~/core/schema";
import {
  compareItems,
  dayLabel,
  dueTimeLabel,
  lateSince,
  ownTaskDue,
  ownTaskItem,
  shortDayLabel,
  weekDates,
  weekdayName,
  weekdayShort,
  weekStartOf,
} from "~/core/todo";
import { DAY_HEADER_HEIGHT } from "~/features/calendar/week-frame";
import { Button } from "~/ui/button";
import { RowList } from "~/ui/list-row";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from "~/ui/popover";
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";
import {
  AddTask,
  type ComposerWeek,
  clearTyped,
  leaveTyped,
  startTask,
  typeOnDay,
  useDraft,
} from "./composer";
import { TaskCard, TaskCardSkeleton, TaskFace } from "./task-card";
import type { ViewProps } from "./todo-lists";
import { useJustChecked } from "./todo-undo";

// Todo's week (docs/V3.md §3.9): seven days side by side, under the same row
// of day names as Schedule's. Where seven columns don't fit (a phone, a
// narrow window), the same cards as a list of days, today first.

/** The items due on each date, soonest first. A check never moves one. */
function byDate(items: readonly TodoItem[]): Map<IsoDate, TodoItem[]> {
  const out = new Map<IsoDate, TodoItem[]>();
  for (const item of [...items].sort(compareItems)) {
    if (item.dueDate === null) continue;
    const day = out.get(item.dueDate) ?? [];
    day.push(item);
    out.set(item.dueDate, day);
  }
  return out;
}

/** Whether anything shown is due in the week `anchor` is in. */
export function weekHasItems(
  anchor: IsoDate,
  items: readonly TodoItem[],
): boolean {
  const dates = new Set(weekDates(weekStartOf(anchor)));
  return items.some((i) => i.dueDate !== null && dates.has(i.dueDate));
}

/**
 * Whether an item goes under Overdue at the top of today's list of days: due
 * before today, and not further back than Sunday night's on a Monday. The
 * caller leaves out what's done.
 */
export function isLateItem(item: TodoItem, today: IsoDate): boolean {
  return (
    item.kind !== "event" &&
    item.dueDate !== null &&
    item.dueDate < today &&
    item.dueDate >= lateSince(today)
  );
}

/**
 * A day's name and date: muted, quieter once it's gone by, and today in ink
 * with its date filled in Todo's color.
 */
export function DayName({
  weekday,
  day,
  when,
}: {
  weekday: string;
  /** The day of the month; the signed-out example has none. */
  day?: number;
  when: "past" | "today" | "ahead";
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex items-center gap-1.5 font-medium text-xs",
        when === "today"
          ? "text-fg"
          : when === "past"
            ? "text-faint"
            : "text-muted",
      )}
    >
      {weekday}
      {day === undefined ? null : (
        <span
          className={cn(
            "tnum",
            when === "today" &&
              cn(
                "flex size-5 items-center justify-center bg-primary text-primary-fg",
                RADIUS.dot,
              ),
          )}
        >
          {day}
        </span>
      )}
    </span>
  );
}

/** A day's heading. An h2: each day is a section of the page's h1. */
function DayHead({
  date,
  today,
  count,
  knowsDue,
  long = false,
  className,
}: {
  date: IsoDate;
  today: IsoDate;
  count: number;
  knowsDue: boolean;
  /** "Friday", where there's room. */
  long?: boolean;
  className?: string;
}) {
  const label = dayLabel(date, today);
  return (
    <h2 className={cn("emph-label flex shrink-0 items-center", className)}>
      <DayName
        weekday={long ? weekdayName(date) : weekdayShort(date)}
        day={Number(date.slice(8))}
        when={date === today ? "today" : date < today ? "past" : "ahead"}
      />
      {/* What a screen reader hears: the whole date, and what's due. */}
      <span className="sr-only">
        {label}
        {label.includes(",") ? "" : `, ${shortDayLabel(date)}`}
        {knowsDue ? `: ${count === 0 ? "nothing due" : `${count} due`}` : null}
      </span>
    </h2>
  );
}

const addOnDayWords = (date: IsoDate) => `Add a task on ${shortDayLabel(date)}`;

/** The form for a task on this day, right where it was pressed. */
function AddOnDayPopover({
  date,
  week,
  trigger,
  anchor,
}: {
  date: IsoDate;
  week: ComposerWeek;
  trigger: ReactElement;
  /** What it opens under, when that isn't all of its trigger. */
  anchor?: RefObject<HTMLElement | null>;
}) {
  const [open, setOpen] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  return (
    <Popover
      open={open}
      onOpenChange={(next, { reason }) => {
        if (next) typeOnDay(date, week);
        else if (reason === "escape-key") clearTyped();
        else leaveTyped();
        setOpen(next);
      }}
    >
      {trigger}
      {anchor ? <PopoverAnchor virtualRef={anchor} /> : null}
      <PopoverContent
        aria-label={addOnDayWords(date)}
        initialFocus={field}
        className="w-88 max-w-[calc(100vw-16px)] p-0"
      >
        <AddTask
          week={week}
          from={date}
          field={field}
          onAdded={() => setOpen(false)}
        />
      </PopoverContent>
    </Popover>
  );
}

/** From the list of days: a + at the end of the day's name. */
function AddOnDayButton({
  date,
  week,
  phone,
}: {
  date: IsoDate;
  week: ComposerWeek;
  /** A phone's opens the page's sheet. */
  phone: boolean;
}) {
  const words = addOnDayWords(date);
  const button = (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={words}
      onClick={
        phone
          ? () => {
              typeOnDay(date, week);
              startTask(date);
            }
          : undefined
      }
      // Its icon lines up with the cards' edge, not its empty padding.
      className="-mr-1.5 ml-auto text-muted max-md:-mr-2"
    >
      <Plus aria-hidden="true" />
    </Button>
  );
  if (phone) return <WithTooltip label={words}>{button}</WithTooltip>;
  return (
    <AddOnDayPopover
      date={date}
      week={week}
      trigger={
        <WithTooltip label={words}>
          <PopoverTrigger render={button} />
        </WithTooltip>
      }
    />
  );
}

/** The rest of a day's column: a click starts a task on it. */
function AddOnDay({ date, week }: { date: IsoDate; week: ComposerWeek }) {
  const row = useRef<HTMLSpanElement>(null);
  return (
    <AddOnDayPopover
      date={date}
      week={week}
      anchor={row}
      trigger={
        <PopoverTrigger
          aria-label={addOnDayWords(date)}
          className="group flex min-h-10 w-full flex-1 items-start text-left text-muted text-xs outline-hidden"
        >
          <span
            ref={row}
            aria-hidden="true"
            className={cn(
              "flex h-9 w-full items-center gap-2 bg-hover-weak px-2 opacity-0 transition-opacity group-hover:opacity-100 outline-ring group-focus-visible:opacity-100 group-focus-visible:outline-2 group-focus-visible:-outline-offset-2 group-data-popup-open:opacity-100",
              RADIUS.control,
            )}
          >
            <Plus className="size-4 shrink-0" />
            Add a task
          </span>
        </PopoverTrigger>
      }
    />
  );
}

/** A day's cards, with the task being typed in its place among them. */
function DayCards({
  date,
  items,
  props,
}: {
  date: IsoDate;
  items: readonly TodoItem[];
  props: ViewProps;
}) {
  // The day a task was started on has the form itself.
  const draft = useDraft(({ draft }) =>
    draft?.dueDate === date && draft.from !== date ? draft : null,
  );
  if (items.length === 0 && draft === null) return null;
  const cards = items.map((item) => (
    <TaskCard key={item.uid} item={item} props={props} />
  ));
  if (draft !== null) {
    const { dueAt, dueDate } = ownTaskDue(draft.dueDate, draft.dueTime);
    const item = ownTaskItem({
      uid: "draft",
      title: draft.title,
      courseCode: draft.courseCode,
      dueAt,
      dueDate,
    });
    const after = items.findIndex((other) => compareItems(item, other) < 0);
    cards.splice(
      after < 0 ? cards.length : after,
      0,
      <TaskFace
        key="draft"
        aria-hidden="true"
        data-testid="todo-draft"
        title={draft.title}
        done={false}
        course={draft.courseCode}
        color={
          draft.courseCode === null
            ? null
            : props.week.courseColor(draft.courseCode)
        }
        time={dueTimeLabel(item)}
        // Not there yet: the hover's fill, with no edge.
        className="bg-hover ring-transparent"
        checkbox={
          <span
            className={cn(
              "mt-0.5 size-4 border border-hairline-strong",
              RADIUS.mark,
            )}
          />
        }
      />,
    );
  }
  return (
    <RowList as="ul" className="flex flex-col gap-1.5 pb-1.5">
      {cards}
    </RowList>
  );
}

/** Cards where cards will be, a few to a day, until the week comes. */
const LOADING_CARDS = [1, 2, 1, 2, 1, 1, 0] as const;

/**
 * The week as seven columns. The day names stay; a day with more than fits
 * scrolls in its own column, so the rest of the week stays in view.
 */
export function WeekGrid({
  anchor,
  props,
  ready,
  empty = null,
}: {
  anchor: IsoDate;
  props: ViewProps;
  /** The week has come; until then, skeleton cards. */
  ready: boolean;
  /** Nothing's due all week: said once, over the open days. */
  empty?: ReactNode;
}) {
  const dates = weekDates(weekStartOf(anchor));
  const due = byDate(props.items);
  return (
    <section
      aria-label="The week"
      aria-busy={!ready || undefined}
      className="@container/week relative grid min-h-0 flex-1 grid-cols-7 grid-rows-[minmax(0,1fr)]"
    >
      {ready ? null : (
        <p role="status" className="sr-only">
          Loading your deadlines
        </p>
      )}
      {dates.map((date, i) => {
        const items = due.get(date) ?? [];
        return (
          <div
            key={date}
            id={`day-${date}`}
            className="flex min-h-0 min-w-0 flex-col"
          >
            <DayHead
              date={date}
              today={props.today}
              count={items.length}
              knowsDue={props.knowsDue}
              className={cn(
                "h-12 border-hairline border-b px-3 pb-px @max-[980px]/week:px-2",
                i > 0 && "border-l",
              )}
            />
            <div
              className={cn(
                "scroll-thin flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-y-contain p-1 @max-[980px]/week:p-0.5",
                i > 0 && "border-hairline border-l",
                empty && "border-transparent",
              )}
            >
              {ready ? (
                <>
                  <DayCards date={date} items={items} props={props} />
                  <AddOnDay date={date} week={props.week} />
                </>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {Array.from({ length: LOADING_CARDS[i] ?? 0 }, (_, n) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: they never reorder
                    <TaskCardSkeleton key={n} />
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      })}
      {empty ? (
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-center p-4 [&_a]:pointer-events-auto [&_button]:pointer-events-auto"
          style={{ top: DAY_HEADER_HEIGHT }}
        >
          {empty}
        </div>
      ) : null}
    </section>
  );
}

/** One day of the list: its name, pinned while its cards scroll, and them. */
export function AgendaDay({
  id,
  labelledBy,
  head,
  end,
  pinned = true,
  children,
}: {
  id?: string;
  labelledBy?: string;
  head: ReactNode;
  /** The example isn't: its page scrolls whole, under the top bar. */
  pinned?: boolean;
  /** A control at the end of the name's line, and no part of the name. */
  end?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={labelledBy} className="pb-3">
      <div
        className={cn(
          "flex h-10 items-center",
          pinned && "sticky top-0 z-20 bg-bg",
        )}
      >
        <div id={labelledBy}>{head}</div>
        {end}
      </div>
      {children}
    </section>
  );
}

/** A list of cards, 6px apart as on the board. */
export function CardList({ children }: { children: ReactNode }) {
  return (
    <RowList as="ul" className="flex flex-col gap-1.5">
      {children}
    </RowList>
  );
}

/**
 * The week as a list of its days, for a phone and a canvas too narrow for
 * seven columns. What's late first, whatever day it was due, then today, the
 * days after it, and what's done or over of the ones gone by; a day with nothing on
 * it isn't listed, but for today (and the day a reminder opened).
 */
export function WeekAgenda({
  anchor,
  day,
  props,
  undated = null,
}: {
  anchor: IsoDate;
  /** Tasks with no date, where no panel shows them: before the days gone by. */
  undated?: ReactNode;
  /** The day the link asked for (`?day=`), listed whatever's on it. */
  day?: IsoDate;
  props: ViewProps;
}) {
  const { today } = props;
  // What you check off stays put until you leave this week, so the rows under
  // it hold still while you check down the list.
  const held = useJustChecked((s) => s.held);
  const isLate = (item: TodoItem) =>
    isLateItem(item, today) &&
    (!props.done.has(item.uid) || held.has(item.uid));
  const thisWeek = weekDates(weekStartOf(anchor)).includes(today);
  const late = thisWeek ? props.items.filter(isLate).sort(compareItems) : [];
  const due = byDate(props.items.filter((item) => !late.includes(item)));
  const dates = weekDates(weekStartOf(anchor)).filter(
    (date) => due.has(date) || date === today || date === day,
  );
  const ahead = thisWeek ? dates.filter((date) => date >= today) : dates;
  const gone = thisWeek ? dates.filter((date) => date < today) : [];
  const section = (date: IsoDate) => {
    const items = due.get(date) ?? [];
    return (
      <AgendaDay
        key={date}
        id={`day-${date}`}
        labelledBy={`todo-day-${date}`}
        head={
          <DayHead
            date={date}
            today={today}
            count={items.length}
            knowsDue={props.knowsDue}
            long
          />
        }
        end={
          <AddOnDayButton
            date={date}
            week={props.week}
            phone={props.openDetails !== undefined}
          />
        }
      >
        {items.length > 0 ? (
          <CardList>
            {items.map((item) => (
              <TaskCard key={item.uid} item={item} props={props} roomy />
            ))}
          </CardList>
        ) : props.knowsDue ? (
          <p className="text-muted text-sm">Nothing due</p>
        ) : null}
      </AgendaDay>
    );
  };
  return (
    <section aria-label="The week" className="flex flex-col px-4 pt-1">
      {late.length > 0 ? (
        <AgendaDay
          labelledBy="todo-late"
          head={<h2 className="emph-label text-warn text-xs">Overdue</h2>}
        >
          <CardList>
            {late.map((item) => (
              <TaskCard key={item.uid} item={item} props={props} roomy dated />
            ))}
          </CardList>
        </AgendaDay>
      ) : null}
      {ahead.map(section)}
      {undated}
      {gone.length > 0 ? (
        <>
          {/* Not a heading: the days under it are. */}
          <p className="mt-3 border-hairline border-t pt-3 text-muted text-xs">
            Earlier this week
          </p>
          {gone.map(section)}
        </>
      ) : null}
    </section>
  );
}

/** The list on its way: two days' names and their cards. */
export function AgendaSkeleton({ today }: { today: IsoDate }) {
  return (
    <div
      role="status"
      aria-label="Loading your deadlines"
      className="px-4 pt-1"
    >
      <AgendaDay
        head={
          <DayName
            weekday={weekdayName(today)}
            day={Number(today.slice(8))}
            when="today"
          />
        }
      >
        <div className="flex flex-col gap-1.5">
          <TaskCardSkeleton />
          <TaskCardSkeleton />
          <TaskCardSkeleton />
        </div>
      </AgendaDay>
    </div>
  );
}
