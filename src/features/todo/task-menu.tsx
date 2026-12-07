import {
  CalendarArrowDown,
  CalendarArrowUp,
  Check,
  ExternalLink,
  Pencil,
  Trash2,
  Undo2,
} from "lucide-react";
import type { ReactElement } from "react";
import { addDays } from "~/core/ics/dates";
import type { TodoItem } from "~/core/schema";
import { isElmsUrl, shortDayLabel, taskFieldsOf } from "~/core/todo";
import {
  ActionContextMenu,
  ActionMenuItem,
  ActionMenuLinkItem,
  ActionMenuSeparator,
} from "~/ui/action-menu";
import { undoToast } from "~/ui/toast";
import { saveFailedNote, TASK_TOAST_ID } from "./task-form";
import type { CheckedVia, ViewProps } from "./todo-lists";
import { useSaveTask } from "./use-todo";

// An item's right-click menu (on a phone, a long press opens it as a
// sheet), the kit's ActionContextMenu: what makes sense for that item.
// Every item checks off; an ELMS item opens in ELMS; your own task can be
// changed, moved a day either way, or deleted, each with Undo.

/**
 * Your own task, a day earlier or later, with Undo: from its long-press
 * menu, or a phone's details sheet. Null for any other item, or no date.
 */
export function useMoveTask(item: TodoItem): ((by: -1 | 1) => void) | null {
  const saveTask = useSaveTask();
  if (item.source !== "own" || item.dueDate === null) return null;
  const from = item.dueDate;
  const save = (fields: ReturnType<typeof taskFieldsOf>) => {
    const send = () =>
      void saveTask(item.uid, fields).then((status) => {
        if (status !== "saved") saveFailedNote(status, send);
      });
    send();
  };
  return (by) => {
    const before = taskFieldsOf(item);
    const dueDate = addDays(from, by);
    save({ ...before, dueDate });
    undoToast({
      id: TASK_TOAST_ID,
      message: `Moved ${item.title} to ${shortDayLabel(dueDate)}`,
      tooltip: "Put it back on its day",
      onUndo: () => save(before),
    });
  };
}

/**
 * An item's actions, the same in its right-click (or long-press) menu and
 * its ⋯ (./todo-lists, TaskMenu), in the same order: check it off, open it
 * in ELMS, and for your own task Edit, a day earlier or later, and Delete.
 * Each also shows without a menu: the checkbox, the row's ELMS link, and a
 * phone's details sheet (docs/COHESION.md, "Click first, right-click as a
 * shortcut").
 */
export function TaskMenuItems({
  item,
  props,
  via,
  onEdit,
  onDelete = () => props.onDeleteTask(item),
}: {
  item: TodoItem;
  props: ViewProps;
  via: CheckedVia;
  onEdit: () => void;
  onDelete?: () => void;
}) {
  const done = props.done.has(item.uid);
  const link = item.link !== null && isElmsUrl(item.link) ? item.link : null;
  const own = item.source === "own";
  const move = useMoveTask(item);

  return (
    <>
      <ActionMenuItem
        icon={done ? <Undo2 aria-hidden /> : <Check aria-hidden />}
        onSelect={() => props.onToggle(item, via)}
      >
        {done ? "Mark not done" : "Mark done"}
      </ActionMenuItem>
      {link ? (
        <ActionMenuLinkItem
          icon={<ExternalLink aria-hidden />}
          href={link}
          render={<a href={link} target="_blank" rel="noopener noreferrer" />}
        >
          Open in ELMS
        </ActionMenuLinkItem>
      ) : null}
      {own ? (
        <>
          <ActionMenuSeparator />
          <ActionMenuItem icon={<Pencil aria-hidden />} onSelect={onEdit}>
            Edit
          </ActionMenuItem>
          {move ? (
            <>
              <ActionMenuItem
                icon={<CalendarArrowUp aria-hidden />}
                onSelect={() => move(-1)}
              >
                Move a day earlier
              </ActionMenuItem>
              <ActionMenuItem
                icon={<CalendarArrowDown aria-hidden />}
                onSelect={() => move(1)}
              >
                Move a day later
              </ActionMenuItem>
            </>
          ) : null}
          <ActionMenuSeparator />
          <ActionMenuItem icon={<Trash2 aria-hidden />} onSelect={onDelete}>
            Delete
          </ActionMenuItem>
        </>
      ) : null}
    </>
  );
}

export function TaskContextMenu({
  item,
  props,
  via,
  onEdit,
  children,
}: {
  item: TodoItem;
  props: ViewProps;
  via: CheckedVia;
  /** Opens the task's fields: in its details on a desktop, in its row on a phone. */
  onEdit: () => void;
  /** The card or row, which the menu opens from. */
  children: ReactElement<Record<string, unknown>>;
}) {
  return (
    <ActionContextMenu target={children} title={item.title}>
      <TaskMenuItems item={item} props={props} via={via} onEdit={onEdit} />
    </ActionContextMenu>
  );
}
