import { useRef, useState } from "react";
import type { CourseCode, CourseColor, IsoDate, TodoItem } from "~/core/schema";
import { Popover, PopoverAnchor } from "~/ui/popover";
import { useArrival } from "./arrival";
import { type ComposerWeek, clearEdits } from "./composer";
import { EditPopover } from "./item-details";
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
  /** What adding or changing a task needs: its courses, and the week. */
  week: ComposerWeek;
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

/** An own task with no date; Edit opens its form over it. */
export function UndatedTask({
  item,
  props,
}: {
  item: TodoItem;
  props: ViewProps;
}) {
  const [editing, setEditing] = useState(false);
  const row = useRef<HTMLLIElement>(null);
  useArrival(item.uid, row);
  const edit = () => setEditing(true);
  return (
    <Popover
      open={editing}
      onOpenChange={(next, { reason }) => {
        if (reason === "escape-key") clearEdits(item.uid);
        setEditing(next);
      }}
    >
      <PopoverAnchor virtualRef={row} />
      <TaskContextMenu item={item} props={props} via="list" onEdit={edit}>
        <TaskRow
          ref={row}
          item={item}
          done={props.done.has(item.uid)}
          haptic={props.finishes(item)}
          onToggle={() => props.onToggle(item, "list")}
          onOpen={edit}
          menu={<TaskMenu item={item} props={props} via="list" onEdit={edit} />}
        />
      </TaskContextMenu>
      <EditPopover
        item={item}
        props={props}
        onClose={() => setEditing(false)}
      />
    </Popover>
  );
}
