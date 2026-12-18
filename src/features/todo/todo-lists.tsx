import { useState } from "react";
import type { CourseCode, CourseColor, IsoDate, TodoItem } from "~/core/schema";
import { taskFieldsOf } from "~/core/todo";
import { ListRow } from "~/ui/list-row";
import { TaskEditor } from "./task-form";
import { TaskContextMenu, TaskMenu } from "./task-menu";
import { TaskRow } from "./todo-item";

// What every view of the items takes, and a task with no date in the panel.

export interface ItemLook {
  course: CourseCode | null;
  /** Null for no course; undefined while the course's isn't known yet. */
  color: CourseColor | null | undefined;
}

/** Where an item was checked off, for `todo_item_checked`: a card or a row. */
export type CheckedVia = "list" | "week";

/** What every view of the items takes. */
export interface ViewProps {
  items: readonly TodoItem[];
  done: ReadonlySet<string>;
  today: IsoDate;
  /** The time, ticking each minute, for "Due in 3 hours". */
  now: number;
  look: (item: TodoItem) => ItemLook;
  onToggle: (item: TodoItem, via: CheckedVia) => void;
  /**
   * Whether checking it off finishes its course's week, so its tap ticks on
   * iPhone as the bar's confetti goes (./sidebar).
   */
  finishes: (item: TodoItem) => boolean;
  /** The courses an own task can be for: on the feed and in your plans. */
  taskCourses: readonly CourseCode[];
  /** Deletes an own task, with Undo. */
  onDeleteTask: (item: TodoItem) => void;
  /** Hides an item's course everywhere in Todo, with Undo. */
  onHideCourse: (item: TodoItem) => void;
  /**
   * We know what's due this week: it has come from our server, and there's
   * something to know it from (ELMS, or a task of yours). Until then an
   * empty week doesn't claim "Nothing due".
   */
  knowsDue: boolean;
  /**
   * A phone's tap on a row: the item's details sheet (./item-sheet). A
   * desktop's cards open a popover instead.
   */
  openDetails?: (item: TodoItem) => void;
}

/** An own task with no date, or its fields while it's changed. */
export function UndatedTask({
  item,
  props,
}: {
  item: TodoItem;
  props: ViewProps;
}) {
  const [editing, setEditing] = useState(false);
  const edit = () => setEditing(true);
  if (editing)
    return (
      <ListRow as="li">
        <TaskEditor
          uid={item.uid}
          initial={taskFieldsOf(item)}
          courses={props.taskCourses}
          today={props.today}
          stacked
          onClose={() => setEditing(false)}
        />
      </ListRow>
    );
  return (
    <TaskContextMenu item={item} props={props} via="list" onEdit={edit}>
      <TaskRow
        item={item}
        done={props.done.has(item.uid)}
        haptic={props.finishes(item)}
        onToggle={() => props.onToggle(item, "list")}
        menu={<TaskMenu item={item} props={props} via="list" onEdit={edit} />}
      />
    </TaskContextMenu>
  );
}
