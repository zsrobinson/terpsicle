import { cn } from "cn";
import type { TodoItem } from "~/core/schema";
import { dueWords, isOverdue } from "~/core/todo";
import { useEasternLabel } from "~/hooks/use-eastern-label";
import { CourseDot, CourseName, SOURCE_WORDS } from "./todo-item";
import type { ViewProps } from "./todo-lists";

/** An item's when and whose: its day and time, its course, where it came from. */
export function ItemFacts({
  item,
  props,
  inLine = false,
}: {
  item: TodoItem;
  props: ViewProps;
  /** On one line, as a sheet's under its title; else the course has its own. */
  inLine?: boolean;
}) {
  const eastern = useEasternLabel();
  const { course, color } = props.look(item);
  const overdue =
    !props.done.has(item.uid) && isOverdue(item, props.now, props.today);
  return (
    <span
      className={cn(
        "flex text-muted text-xs",
        inLine ? "flex-wrap items-center gap-x-1" : "flex-col gap-1",
      )}
    >
      {/* The card's words: "Overdue", then the time, a space between. */}
      <span
        className={cn("tnum flex flex-wrap gap-x-1", overdue && "text-warn")}
      >
        {overdue ? <span>Overdue</span> : null}
        <span>{dueWords(item, props.today, { eastern })}</span>
      </span>
      {inLine ? <span aria-hidden="true">·</span> : null}
      <span className="flex min-w-0 items-center gap-1.5">
        {course !== null || item.courseLabel !== null ? (
          <>
            <CourseDot color={color} />
            <CourseName code={course} label={item.courseLabel} />
            <span aria-hidden="true">·</span>
          </>
        ) : null}
        <span className="shrink-0">{SOURCE_WORDS[item.source]}</span>
      </span>
    </span>
  );
}
