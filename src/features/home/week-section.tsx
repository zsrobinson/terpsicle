import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { Check } from "lucide-react";
import { useMemo } from "react";
import { type ClassWeek, weekByClass, weekOf } from "~/core/home";
import type { CourseCode, CourseColor, TermId, TodoItem } from "~/core/schema";
import type { HomeSnapshot } from "~/core/schema/home-snapshot";
import { dueTimeLabel, dueWords, relativeDue } from "~/core/todo/list";
import type { WeekStart } from "~/core/todo/weeks";
import { TodoCheckbox } from "~/features/todo/todo-item";
import { useEasternLabel } from "~/hooks/use-eastern-label";
import { ListRow } from "~/ui/list-row";
import { WithTooltip } from "~/ui/tooltip";
import { useCheckOff } from "./check-off";
import { HomeMeter } from "./meter";
import {
  CourseDot,
  HOME_ROW,
  HomeCourseLink,
  HomeError,
  HomeList,
  HomeSection,
  HomeSkeleton,
  homeLinkClicked,
} from "./section";
import { reservedRows, useRememberRows } from "./snapshot";
import type { HomeClock, HomeTodo } from "./use-home";

// "This week" (docs/PRODUCT-MODEL.md §3, "/home"; the owner: "todo status
// across classes for the week"): Todo's week, a class to a row, one row per
// class however much it has. Each row has the class's next open item,
// checked off right here with Undo, and how much of its week is done
// ("3 of 5 done"). While the week loads it holds the last visit's number of
// rows. Titles and course names come from ELMS: plain text, `data-private`.

export function WeekSection({
  clock,
  todo,
  weekStart,
  colors,
  termId,
  snapshot,
}: {
  clock: HomeClock;
  todo: HomeTodo;
  weekStart: WeekStart;
  colors: Readonly<Record<CourseCode, CourseColor>>;
  /** The term in session, where a class's code opens it in Schedule. */
  termId: TermId | null;
  snapshot: HomeSnapshot;
}) {
  const rows = useMemo(
    () =>
      weekByClass(
        todo.items,
        todo.done,
        weekOf(clock.today, weekStart),
        todo.course,
      ),
    [todo, clock.today, weekStart],
  );
  const check = useCheckOff(todo.done);
  const ready = todo.phase === "ready";
  // Nothing due: the next visit leaves the part out from its first paint.
  useRememberRows("week", ready && todo.connected ? rows.length : null);

  // Nothing due is nothing to show: the part isn't there (review round 2).
  if (ready && todo.connected && rows.length === 0) return null;
  return (
    <HomeSection
      product="todo"
      title="This week"
      to="/todo"
      tooltip="Your deadlines, by week"
    >
      {todo.phase === "failed" ? (
        <HomeError
          rows={reservedRows(snapshot, "week")}
          message="Couldn't load your deadlines."
          onRetry={todo.retry}
        />
      ) : !ready ? (
        <HomeSkeleton
          rows={reservedRows(snapshot, "week")}
          label="Loading your deadlines"
        />
      ) : (
        <HomeList label="This week, by class">
          {rows.map((row) => (
            <ClassWeekRow
              key={row.key}
              row={row}
              clock={clock}
              termId={termId}
              color={row.code ? (colors[row.code] ?? null) : null}
              onCheck={check}
            />
          ))}
        </HomeList>
      )}
    </HomeSection>
  );
}

function ClassWeekRow({
  row,
  clock,
  termId,
  color,
  onCheck,
}: {
  row: ClassWeek;
  clock: HomeClock;
  termId: TermId | null;
  color: CourseColor | null;
  onCheck: (item: TodoItem) => void;
}) {
  const next = row.open[0] ?? null;
  const more = row.open.length - 1;
  const name = row.code ?? row.label ?? "Your tasks";
  return (
    <ListRow
      as="li"
      align="start"
      className={HOME_ROW}
      data-home-class={row.key}
      lead={
        next ? (
          <TodoCheckbox
            title={next.title}
            done={false}
            onToggle={() => onCheck(next)}
            // Its box on the main line's middle (12px down its 24px).
            className="-my-3 -mr-2 -ml-3 translate-y-0.5 md:-my-1.5 md:-mr-1.5 md:-ml-2"
          />
        ) : (
          // Where the box would be: this class's week is done.
          <span className="-my-3 -mr-2 -ml-3 flex size-11 translate-y-0.5 items-center justify-center text-muted md:-my-1.5 md:-mr-1.5 md:-ml-2 md:size-8">
            <Check size={14} aria-hidden="true" />
          </span>
        )
      }
      secondary={
        next ? <DueLine item={next} clock={clock} more={more} /> : undefined
      }
      trail={
        <HomeMeter
          value={row.done}
          max={row.total}
          words={`${row.done} of ${row.total} done`}
          color={color}
        />
      }
    >
      <p className="flex min-w-0 items-start gap-2">
        {row.code ? (
          <span className="flex shrink-0">
            <HomeCourseLink
              code={row.code}
              termId={termId}
              color={color}
              stretch={false}
            />
          </span>
        ) : (
          <span
            className={cn(
              "flex items-start gap-2",
              // Your own tasks say so whole; an ELMS course's name, which
              // can run long, gives way to the item.
              row.label ? "min-w-0 max-w-[40%]" : "shrink-0",
            )}
          >
            <CourseDot color={null} className="mt-2" />
            <span
              data-private=""
              className={cn(
                "font-semibold text-fg",
                row.label ? "truncate" : "whitespace-nowrap",
              )}
            >
              {name}
            </span>
          </span>
        )}
        {next ? (
          // Cut short to the row, the whole of it in the tooltip; it opens
          // the item's week in Todo.
          <WithTooltip label={`${next.title}. View it in Todo`}>
            <Link
              to="/todo"
              search={next.dueDate ? { date: next.dueDate } : {}}
              onClick={() => homeLinkClicked("todo")}
              data-private=""
              // A phone wraps it to two lines rather than cut it short.
              className="min-w-0 text-fg hover:underline max-md:line-clamp-2 md:truncate"
            >
              {next.title}
            </Link>
          </WithTooltip>
        ) : (
          <span className="text-muted">All done this week</span>
        )}
      </p>
    </ListRow>
  );
}

/** When the next item's due, and how many more the class has this week. */
function DueLine({
  item,
  clock,
  more,
}: {
  item: TodoItem;
  clock: HomeClock;
  more: number;
}) {
  const relative = relativeDue(item, clock.now, clock.today);
  const eastern = useEasternLabel();
  return (
    <span className="flex flex-wrap items-center gap-x-2">
      {relative ? (
        <WithTooltip label={`Due today at ${dueTimeLabel(item, { eastern })}`}>
          <time dateTime={item.dueAt ?? undefined} className="tnum">
            {relative}
            <span className="sr-only">
              , at {dueTimeLabel(item, { eastern })}
            </span>
          </time>
        </WithTooltip>
      ) : (
        <span className="tnum">{dueWords(item, clock.today, { eastern })}</span>
      )}
      {more > 0 ? <span>+{more} more this week</span> : null}
    </span>
  );
}
