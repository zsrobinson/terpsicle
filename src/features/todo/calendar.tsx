import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { ExternalLink, Plus } from "lucide-react";
import {
  type ReactElement,
  type ReactNode,
  type RefObject,
  useRef,
  useState,
} from "react";
import { IntegrationLabel } from "~/components/brand/integration-label";
import { addDays } from "~/core/ics/dates";
import type { IsoDate, TodoItem } from "~/core/schema";
import {
  compareItems,
  dayLabel,
  dueTimeLabel,
  dueWords,
  isElmsUrl,
  shortDayLabel,
  taskFieldsOf,
  weekDates,
  weekdayShort,
  weekStartOf,
} from "~/core/todo";
import { tintStyle } from "~/features/calendar/tint";
import { DAY_HEADER_HEIGHT } from "~/features/calendar/week-frame";
import { Button } from "~/ui/button";
import { SECTION_BAND } from "~/ui/list-row";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from "~/ui/popover";
import { WithTooltip } from "~/ui/tooltip";
import { startTask } from "./composer";
import { dayKind, dayShade } from "./day-shade";
import { TaskEditor } from "./task-form";
import { TaskContextMenu } from "./task-menu";
import { CourseTag, SOURCE_WORDS, TodoCheckbox } from "./todo-item";
import { type CheckedVia, Rows, TaskMenu, type ViewProps } from "./todo-lists";

// Todo's week (docs/V3.md §3.9): seven days side by side, edge to edge and
// shaded as Schedule's week is, each item a card in its course's tint. A
// click on a day's empty space starts a task on that day. Phones get the
// same week as its days, one under another.

/** The items due on each date, soonest first. */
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

/** "+" on a day: starts a task there. Fills what's left of the day on a desktop. */
function AddOnDay({
  date,
  hover,
  className,
  children,
}: {
  date: IsoDate;
  /** Half a step over the day's body at most (./day-shade). */
  hover: string;
  className?: string;
  children?: ReactNode;
}) {
  const label = `Add a task on ${shortDayLabel(date)}`;
  return (
    <WithTooltip label={label} shortcut="Q">
      <button
        type="button"
        aria-label={label}
        onClick={() => startTask(date)}
        className={cn(
          "group flex w-full items-start gap-1 text-muted text-sm transition-colors hover:text-fg",
          hover,
          className,
        )}
      >
        {children ?? (
          <Plus
            size={14}
            aria-hidden="true"
            className="m-1.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
          />
        )}
      </button>
    </WithTooltip>
  );
}

/**
 * An item's details, from its card: when, what course, where it came from,
 * and what can be done with it: check it off, open it in ELMS, or (your own
 * task) edit or delete it.
 */
function ItemDetails({
  item,
  props,
  via,
  startEditing = false,
  onClose,
}: {
  item: TodoItem;
  props: ViewProps;
  via: CheckedVia;
  /** Opened from the menu's Edit: the fields at once. */
  startEditing?: boolean;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState(startEditing);
  const { course, color } = props.look(item);
  const done = props.done.has(item.uid);
  const link = item.link !== null && isElmsUrl(item.link) ? item.link : null;
  if (editing)
    return (
      <TaskEditor
        uid={item.uid}
        initial={taskFieldsOf(item)}
        courses={props.taskCourses}
        today={props.today}
        stacked
        onClose={onClose}
      />
    );
  return (
    <div className="flex flex-col gap-2">
      {/* The popover's title: it heads what's under it (DESIGN §7.8). */}
      <p data-private="" className="emph-title break-words text-base">
        {item.title}
      </p>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted text-sm">
        <CourseTag code={course} label={item.courseLabel} color={color} />
        <span className="tnum">{dueWords(item, props.today)}</span>
        <span>{SOURCE_WORDS[item.source]}</span>
      </p>
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <WithTooltip label={done ? "Put it back on the list" : "Check it off"}>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              props.onToggle(item, via);
              onClose();
            }}
          >
            {done ? "Mark not done" : "Mark done"}
          </Button>
        </WithTooltip>
        {link ? (
          <WithTooltip label="Open it in ELMS, in a new tab">
            <Button
              size="sm"
              variant="ghost"
              render={
                <a href={link} target="_blank" rel="noopener noreferrer" />
              }
            >
              <ExternalLink aria-hidden="true" />
              Open in ELMS
            </Button>
          </WithTooltip>
        ) : null}
        {item.source === "own" ? (
          <TaskMenu
            item={item}
            onEdit={() => setEditing(true)}
            onDelete={() => {
              onClose();
              props.onDeleteTask(item);
            }}
          />
        ) : null}
      </div>
    </div>
  );
}

/** A button that opens an item's details over the calendar. */
function WithDetails({
  item,
  props,
  via,
  shown,
  onShown,
  anchor,
  children,
}: {
  item: TodoItem;
  props: ViewProps;
  via: CheckedVia;
  /** What it opens under, edge to edge: the whole card, not its title. */
  anchor: RefObject<Element | null>;
  /** Open, and whether on its fields (the menu's Edit). */
  shown: "details" | "edit" | null;
  onShown: (shown: "details" | "edit" | null) => void;
  children: (trigger: { label: string }) => ReactElement;
}) {
  const setOpen = (open: boolean) => onShown(open ? "details" : null);
  return (
    <Popover open={shown !== null} onOpenChange={setOpen}>
      <PopoverAnchor virtualRef={anchor} />
      <WithTooltip label="Details">
        <PopoverTrigger
          render={children({ label: `${item.title}, details` })}
        />
      </WithTooltip>
      <PopoverContent className="w-80 max-w-[calc(100vw-16px)]">
        <ItemDetails
          key={shown ?? "closed"}
          item={item}
          props={props}
          via={via}
          startEditing={shown === "edit"}
          onClose={() => setOpen(false)}
        />
      </PopoverContent>
    </Popover>
  );
}

/**
 * One item in a week's column: its checkbox, then its title and, under it,
 * its time and course, as a phone's rows have them. The title is what you
 * look for; nothing in the card can run past its edge.
 */
function WeekCard({ item, props }: { item: TodoItem; props: ViewProps }) {
  const done = props.done.has(item.uid);
  const { course, color } = props.look(item);
  const [shown, setShown] = useState<"details" | "edit" | null>(null);
  const card = useRef<HTMLLIElement>(null);
  return (
    <TaskContextMenu
      item={item}
      props={props}
      via="week"
      onEdit={() => setShown("edit")}
    >
      <li
        ref={card}
        data-testid="todo-chip"
        style={!done && color ? tintStyle(color) : undefined}
        className={cn(
          "flex items-start border text-xs",
          (done || !color) && "border-hairline-strong bg-panel",
          done && "text-muted",
        )}
      >
        <TodoCheckbox
          title={item.title}
          done={done}
          onToggle={() => props.onToggle(item, "week")}
          haptic={props.finishes(item)}
          className="md:size-7"
        />
        <WithDetails
          item={item}
          props={props}
          via="week"
          shown={shown}
          onShown={setShown}
          anchor={card}
        >
          {({ label }) => (
            <button
              type="button"
              aria-label={label}
              className="min-w-0 flex-1 py-1.5 pr-1.5 text-left"
            >
              <span
                data-private=""
                className={cn(
                  "line-clamp-3 break-words font-medium text-sm",
                  done && "line-through",
                )}
              >
                {item.title}
              </span>
              {/* Faded like a block's time on the tint; muted text on a done
                card can't fade further and stay readable. A narrow column
                wraps the course under the time rather than past the edge. */}
              <span
                className={cn(
                  "tnum mt-0.5 flex flex-wrap gap-x-1",
                  !done && (color ? "opacity-80" : "text-muted"),
                )}
              >
                {course ? <span className="ident">{course}</span> : null}
                <span className="whitespace-nowrap">{dueTimeLabel(item)}</span>
              </span>
            </button>
          )}
        </WithDetails>
      </li>
    </TaskContextMenu>
  );
}

/** Today's date, marked in Todo's color on its heading. */
const TODAY_MARK =
  "bg-product-todo-soft px-1 text-product-todo-text shadow-[inset_0_-2px_0_var(--product-todo-line)]";

/** What a screen reader hears for a day's heading: its whole date and what's due. */
function DayWords({
  date,
  today,
  count,
  knowsDue,
}: {
  date: IsoDate;
  today: IsoDate;
  count: number;
  knowsDue: boolean;
}) {
  const label = dayLabel(date, today);
  return (
    <span className="sr-only">
      {label}
      {label.includes(",") ? "" : `, ${shortDayLabel(date)}`}
      {knowsDue ? `: ${count === 0 ? "nothing due" : `${count} due`}` : null}
    </span>
  );
}

/**
 * The day's heading over its column, in the week's row of day names, the
 * height of Schedule's. An h2: each day is a section of the page's h1.
 */
function DayHead({
  date,
  today,
  count,
  knowsDue,
}: {
  date: IsoDate;
  today: IsoDate;
  count: number;
  knowsDue: boolean;
}) {
  const isToday = date === today;
  return (
    <h2
      className={cn(
        // Pinned while the week scrolls, as Schedule's day names are.
        "sticky top-0 z-10 flex shrink-0 items-center gap-1.5 border-hairline border-b px-2 text-sm",
        // A day's name heads its column: Label, and today Heading.
        isToday ? "emph-heading" : "emph-label",
        dayShade(date, today).head.className,
      )}
      style={{ height: DAY_HEADER_HEIGHT }}
    >
      <span aria-hidden="true">{weekdayShort(date)}</span>
      <span aria-hidden="true" className={cn("tnum", isToday && TODAY_MARK)}>
        {Number(date.slice(8))}
      </span>
      <DayWords date={date} today={today} count={count} knowsDue={knowsDue} />
    </h2>
  );
}

/**
 * Desktop: the week as seven columns, edge to edge under the bar, as
 * Schedule's week is.
 */
export function WeekGrid({
  anchor,
  props,
}: {
  anchor: IsoDate;
  props: ViewProps;
}) {
  const dates = weekDates(weekStartOf(anchor));
  const due = byDate(props.items);
  return (
    <section aria-label="The week" className="grid flex-1 grid-cols-7">
      {dates.map((date, i) => {
        const items = due.get(date) ?? [];
        const shade = dayShade(date, props.today);
        return (
          <div
            key={date}
            id={`day-${date}`}
            data-day={dayKind(date, props.today)}
            className={cn(
              "flex min-w-0 flex-col",
              i > 0 && "border-hairline border-l",
              shade.body.className,
            )}
          >
            <DayHead
              date={date}
              today={props.today}
              count={items.length}
              knowsDue={props.knowsDue}
            />
            {items.length > 0 ? (
              <ul className="space-y-1 p-1">
                {items.map((item) => (
                  <WeekCard key={item.uid} item={item} props={props} />
                ))}
              </ul>
            ) : null}
            <AddOnDay
              date={date}
              hover={shade.hover.className}
              // Taller when a hint floats at the week's bottom (./todo-page).
              className="min-h-[max(--spacing(10),var(--todo-hint-room,0px))] flex-1"
            />
          </div>
        );
      })}
    </section>
  );
}

/**
 * Phones: the week as its days, one under another, each under a heading
 * shaded as the desktop's are, with its rows and a + to add a task there.
 */
export function WeekAgenda({
  anchor,
  props,
}: {
  anchor: IsoDate;
  props: ViewProps;
}) {
  const dates = weekDates(weekStartOf(anchor));
  const due = byDate(props.items);
  return (
    <section aria-label="The week">
      {dates.map((date) => {
        const items = due.get(date) ?? [];
        const open = items.filter((i) => !props.done.has(i.uid));
        const done = items.filter((i) => props.done.has(i.uid));
        const shade = dayShade(date, props.today);
        const add = `Add a task on ${shortDayLabel(date)}`;
        return (
          <section
            key={date}
            id={`day-${date}`}
            data-day={dayKind(date, props.today)}
            aria-labelledby={`todo-day-${date}`}
            className={shade.body.className}
          >
            {/* The sidebars' section band (~/ui/list-row), shaded as the
                desktop's day names are. */}
            <div className={cn(SECTION_BAND, "pr-1", shade.head.className)}>
              <h2
                id={`todo-day-${date}`}
                // The band's weight, as the sidebar's: a day never reads
                // lighter than the rows it heads.
                className="emph-heading flex min-w-0 flex-1 items-baseline gap-2 text-sm"
              >
                {dayLabel(date, props.today)}
                {date === props.today ? (
                  <span className={cn("emph-meta tnum", TODAY_MARK)}>
                    {shortDayLabel(date)}
                  </span>
                ) : date === addDays(props.today, 1) ||
                  date === addDays(props.today, -1) ? (
                  <span className="emph-meta">{shortDayLabel(date)}</span>
                ) : null}
              </h2>
              {/* An empty day says so in its band: a row of its own for
                  each would push today off a phone's first screen. */}
              {items.length === 0 && props.knowsDue ? (
                <span className="emph-meta shrink-0 pr-1 text-sm">
                  Nothing due
                </span>
              ) : null}
              <WithTooltip label={add} shortcut="Q">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={add}
                  onClick={() => startTask(date)}
                >
                  <Plus aria-hidden="true" />
                </Button>
              </WithTooltip>
            </div>
            {items.length === 0 ? null : (
              <ul className="px-4">
                <Rows items={open} done={false} props={props} />
                <Rows items={done} done props={props} />
              </ul>
            )}
          </section>
        );
      })}
    </section>
  );
}

/** "View schedule" in the week's header: its classes, in the scheduler, on the term's main plan. */
export function ScheduleLink({
  term,
  planId,
  label,
  onClick,
}: {
  term: string;
  /** The term's main plan, opened there (V2 §5.5). */
  planId?: string;
  label: string;
  onClick: () => void;
}) {
  return (
    <WithTooltip label={label}>
      <Link
        to="/schedule"
        search={planId ? { term, planId } : { term }}
        onClick={onClick}
        className="text-muted underline-offset-2 hover:text-fg hover:underline max-md:py-3"
      >
        <IntegrationLabel product="schedule" />
      </Link>
    </WithTooltip>
  );
}
