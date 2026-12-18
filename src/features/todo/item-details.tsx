import { useState } from "react";
import type { TodoItem } from "~/core/schema";
import { isElmsUrl, taskFieldsOf } from "~/core/todo";
import { Button } from "~/ui/button";
import { OUTSIDE_TAB, OutsideArrow } from "~/ui/outside-link";
import { WithTooltip } from "~/ui/tooltip";
import { ItemFacts } from "./item-facts";
import { TaskEditor } from "./task-form";
import { TaskMenu } from "./task-menu";
import type { CheckedVia, ViewProps } from "./todo-lists";

/**
 * An item's details, the popover on its card: when, what course, where it
 * came from, and what can be done with it: check it off, open it in ELMS, or
 * (your own task) edit, move a day either way, or delete it. A phone has
 * them in its menu sheet (./item-sheet).
 */
export function ItemDetails({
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
  const { course } = props.look(item);
  const courseName = course ?? item.courseLabel;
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
      <p data-private="" className="emph-title break-words text-sm">
        {item.title}
      </p>
      <ItemFacts item={item} props={props} />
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
              render={<a href={link} {...OUTSIDE_TAB} />}
            >
              Open in ELMS
              <OutsideArrow />
            </Button>
          </WithTooltip>
        ) : null}
        {item.source === "own" || courseName !== null ? (
          // An ELMS item's extra action, hiding its course, is in its card's
          // own ⋯, which touch doesn't have.
          <span
            className={
              item.source === "own" ? undefined : "pointer-fine:hidden"
            }
          >
            <TaskMenu
              item={item}
              props={props}
              via={via}
              onEdit={() => setEditing(true)}
              onDelete={() => {
                onClose();
                props.onDeleteTask(item);
              }}
            />
          </span>
        ) : null}
      </div>
    </div>
  );
}
