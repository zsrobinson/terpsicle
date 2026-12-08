import { MoreHorizontal } from "lucide-react";
import { useRef, useState } from "react";
import type { CourseCode, CourseColor, IsoDate, TodoItem } from "~/core/schema";
import { relativeDue, taskFieldsOf } from "~/core/todo";
import { ActionMenu } from "~/ui/action-menu";
import { Button } from "~/ui/button";
import { useSettled } from "~/ui/collapse";
import { ListRow } from "~/ui/list-row";
import { TaskEditor } from "./task-form";
import { TaskContextMenu, TaskMenuItems } from "./task-menu";
import { TodoItemRow } from "./todo-item";

// Items as rows (docs/V3.md §3.9): a phone's days, and No date in the
// sidebar. An own task's row has a ⋯ with its right-click menu's actions.

export interface ItemLook {
  course: CourseCode | null;
  color: CourseColor | null;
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
  /**
   * We know what's due this week: it has come from our server, and there's
   * something to know it from (ELMS, or a task of yours). Until then an
   * empty day says nothing: "Nothing due" would be a guess (offline, or
   * before ELMS is connected, a wrong one).
   */
  knowsDue: boolean;
  /**
   * A phone's tap on a row: the item's details sheet (./item-sheet). A
   * desktop's rows have none: its week's cards open a popover instead.
   */
  openDetails?: (item: TodoItem) => void;
}

/**
 * An own task's ⋯: its right-click menu's actions, the same ones in the same
 * order (./task-menu), for whoever doesn't right-click.
 */
export function TaskMenu({
  item,
  props,
  via,
  onEdit,
  onDelete,
  className,
}: {
  item: TodoItem;
  props: ViewProps;
  via: CheckedVia;
  onEdit: () => void;
  onDelete?: () => void;
  className?: string;
}) {
  const editing = useRef(false);
  return (
    <ActionMenu
      title={item.title}
      tooltip="Actions for this task"
      align="end"
      // Edit's fields take focus, in the row's place: not back to the ⋯.
      finalFocus={() => {
        const sent = editing.current;
        editing.current = false;
        return sent ? false : null;
      }}
      trigger={
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`${item.title} options`}
          className={className}
        >
          <MoreHorizontal aria-hidden="true" />
        </Button>
      }
    >
      <TaskMenuItems
        item={item}
        props={props}
        via={via}
        onEdit={() => {
          editing.current = true;
          onEdit();
        }}
        onDelete={onDelete}
      />
    </ActionMenu>
  );
}

/** An own task: its row with Edit and Delete, or its fields while it's changed. */
function OwnTaskRow({
  item,
  done,
  props,
  arrive,
}: {
  item: TodoItem;
  done: boolean;
  props: ViewProps;
  arrive: boolean;
}) {
  const [editing, setEditing] = useState(false);
  if (editing)
    return (
      <ListRow as="li" className="mx-0 px-0">
        <TaskEditor
          uid={item.uid}
          initial={taskFieldsOf(item)}
          courses={props.taskCourses}
          today={props.today}
          onClose={() => setEditing(false)}
        />
      </ListRow>
    );
  return (
    <TaskContextMenu
      item={item}
      props={props}
      via="list"
      onEdit={() => setEditing(true)}
    >
      <TodoItemRow
        item={item}
        done={done}
        arrive={arrive}
        {...props.look(item)}
        relative={relativeDue(item, props.now, props.today)}
        onToggle={() => props.onToggle(item, "list")}
        onOpen={opener(props, item)}
        haptic={props.finishes(item)}
        menu={
          <TaskMenu
            item={item}
            props={props}
            via="list"
            onEdit={() => setEditing(true)}
            className="-my-3 md:-my-1.5"
          />
        }
      />
    </TaskContextMenu>
  );
}

export function Rows({
  items,
  done,
  props,
}: {
  items: readonly TodoItem[];
  done: boolean;
  props: ViewProps;
}) {
  // A task added, or moved here by its check, settles in (§5, row 2).
  const arrive = useSettled();
  return items.map((item) =>
    item.source === "own" ? (
      <OwnTaskRow
        key={item.uid}
        item={item}
        done={done}
        props={props}
        arrive={arrive}
      />
    ) : (
      <TaskContextMenu
        key={item.uid}
        item={item}
        props={props}
        via="list"
        onEdit={() => {}}
      >
        <TodoItemRow
          item={item}
          done={done}
          arrive={arrive}
          {...props.look(item)}
          relative={relativeDue(item, props.now, props.today)}
          onToggle={() => props.onToggle(item, "list")}
          onOpen={opener(props, item)}
          haptic={props.finishes(item)}
        />
      </TaskContextMenu>
    ),
  );
}

/** A row's tap, where the page gives one (a phone). */
function opener(props: ViewProps, item: TodoItem): (() => void) | undefined {
  const open = props.openDetails;
  return open ? () => open(item) : undefined;
}
