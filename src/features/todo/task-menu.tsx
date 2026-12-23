import { useQueryClient } from "@tanstack/react-query";
import {
  CalendarArrowDown,
  CalendarArrowUp,
  Check,
  EyeOff,
  MoreHorizontal,
  Pencil,
  Trash2,
  Undo2,
} from "lucide-react";
import { type ReactElement, useRef } from "react";
import { addDays } from "~/core/ics/dates";
import type { TodoItem } from "~/core/schema";
import { isElmsUrl, shortDayLabel, taskFieldsOf } from "~/core/todo";
import { focusMovedRow, focusPastRow } from "~/lib/focus-once-drawn";
import {
  ActionContextMenu,
  ActionMenu,
  ActionMenuItem,
  ActionMenuLinkItem,
  ActionMenuSeparator,
} from "~/ui/action-menu";
import { Button } from "~/ui/button";
import { OUTSIDE_TAB, OutsideArrow } from "~/ui/outside-link";
import { signInKeepingTyped } from "./composer";
import { ItemFacts } from "./item-facts";
import { saveFailedNote, TASK_TOAST_ID } from "./task-notes";
import type { CheckedVia, ViewProps } from "./todo-lists";
import { itemNow } from "./todo-mutations";
import { offerUndo } from "./todo-undo";
import { useSaveTask } from "./use-todo";

// An item's right-click menu (on a phone, a long press opens it as a
// sheet), the kit's ActionContextMenu: what makes sense for that item.
// Every item checks off; an ELMS item opens in ELMS; your own task can be
// changed, moved a day either way, or deleted, each with Undo.

/**
 * Your own task, a day earlier or later, with Undo, from its menu. Null for
 * any other item, or no date.
 */
export function useMoveTask(item: TodoItem): ((by: -1 | 1) => void) | null {
  const client = useQueryClient();
  const saveTask = useSaveTask();
  if (item.source !== "own" || item.dueDate === null) return null;
  const from = item.dueDate;
  const save = (
    fields: ReturnType<typeof taskFieldsOf>,
    onFailed?: () => void,
  ) => {
    const send = () =>
      void saveTask(item.uid, fields).then((status) => {
        if (status === "saved") return;
        onFailed?.();
        saveFailedNote(status, send, signInKeepingTyped);
      });
    send();
  };
  return (by) => {
    const dueDate = addDays(from, by);
    save({ ...taskFieldsOf(item), dueDate }, () => withdraw());
    const withdraw = offerUndo({
      id: TASK_TOAST_ID,
      message: `Moved ${item.title} to ${shortDayLabel(dueDate)}`,
      tooltip: "Put it back on its day",
      onUndo: () => {
        // Only the day: the rest may have been edited since, and so may the
        // day, which leaves nothing of the move to take back.
        const now = itemNow(client, item.uid) ?? { ...item, dueDate };
        if (now.dueDate === dueDate)
          save({ ...taskFieldsOf(now), dueDate: from });
      },
    });
  };
}

/** An item's row or card, where focus goes to it (~/lib/focus-once-drawn). */
export const taskRowId = (item: TodoItem) => `task:${item.uid}`;

/**
 * An item's actions, for its ⋯ and its right-click (or long-press) menu:
 * check it off, open it in ELMS, change or move your own task, hide its
 * course, delete your own task.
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
  /** Opens its form; left out in the form itself. */
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const done = props.done.has(item.uid);
  const link = item.link !== null && isElmsUrl(item.link) ? item.link : null;
  const own = item.source === "own";
  const move = useMoveTask(item);

  const { course } = props.look(item);
  const courseName = course ?? item.courseLabel;
  const moveTo = (by: -1 | 1) => {
    focusMovedRow(taskRowId(item));
    move?.(by);
  };
  // The last one leaves its day's "Add a task", or, with no date, the panel's.
  const focusNext = () =>
    focusPastRow(taskRowId(item), () =>
      document.querySelector<HTMLElement>(
        item.dueDate === null
          ? "button[data-add-task], [data-add-task] textarea"
          : `#day-${item.dueDate} button`,
      ),
    );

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
          icon={<OutsideArrow className="size-4" />}
          href={link}
          render={<a href={link} {...OUTSIDE_TAB} />}
        >
          Open in ELMS
        </ActionMenuLinkItem>
      ) : null}
      {own ? (
        <>
          {onEdit || move ? <ActionMenuSeparator /> : null}
          {onEdit ? (
            <ActionMenuItem icon={<Pencil aria-hidden />} onSelect={onEdit}>
              Edit
            </ActionMenuItem>
          ) : null}
          {move ? (
            <>
              <ActionMenuItem
                icon={<CalendarArrowUp aria-hidden />}
                onSelect={() => moveTo(-1)}
              >
                Move a day earlier
              </ActionMenuItem>
              <ActionMenuItem
                icon={<CalendarArrowDown aria-hidden />}
                onSelect={() => moveTo(1)}
              >
                Move a day later
              </ActionMenuItem>
            </>
          ) : null}
        </>
      ) : null}
      {courseName !== null ? (
        <>
          <ActionMenuSeparator />
          <ActionMenuItem
            icon={<EyeOff aria-hidden />}
            onSelect={() => {
              focusNext();
              props.onHideCourse(item);
            }}
          >
            Hide {courseName}
          </ActionMenuItem>
        </>
      ) : null}
      {own ? (
        <>
          <ActionMenuSeparator />
          <ActionMenuItem
            variant="destructive"
            icon={<Trash2 aria-hidden />}
            onSelect={() => {
              focusNext();
              onDelete();
            }}
          >
            Delete
          </ActionMenuItem>
        </>
      ) : null}
    </>
  );
}

/** An item's ⋯: its right-click menu's actions, in the same order. */
export function TaskMenu({
  item,
  props,
  via,
  onEdit,
  onDelete,
  size = "icon-sm",
}: {
  item: TodoItem;
  props: ViewProps;
  via: CheckedVia;
  onEdit?: () => void;
  onDelete?: () => void;
  size?: "icon-sm" | "icon-xs";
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
          size={size}
          // Over the row's own target, its title.
          className="relative z-10"
          aria-label={`${item.title} options`}
          data-row-of={taskRowId(item)}
        >
          <MoreHorizontal aria-hidden="true" />
        </Button>
      }
    >
      <TaskMenuItems
        item={item}
        props={props}
        via={via}
        onEdit={
          onEdit &&
          (() => {
            editing.current = true;
            onEdit();
          })
        }
        onDelete={onDelete}
      />
    </ActionMenu>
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
    <ActionContextMenu
      target={children}
      title={item.title}
      // A phone's long press opens the same sheet a tap does (./item-sheet).
      description={<ItemFacts item={item} props={props} inLine />}
    >
      <TaskMenuItems item={item} props={props} via={via} onEdit={onEdit} />
    </ActionContextMenu>
  );
}
