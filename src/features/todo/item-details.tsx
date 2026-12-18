import { ExternalLink } from "lucide-react";
import { useState } from "react";
import type { TodoItem } from "~/core/schema";
import { dueWords, isElmsUrl, taskFieldsOf } from "~/core/todo";
import { useEasternLabel } from "~/hooks/use-eastern-label";
import { Button } from "~/ui/button";
import { WithTooltip } from "~/ui/tooltip";
import { TaskEditor } from "./task-form";
import { TaskMenu, useMoveTask } from "./task-menu";
import { CourseDot, CourseName, SOURCE_WORDS } from "./todo-item";
import type { CheckedVia, ViewProps } from "./todo-lists";

/**
 * An item's details, from its card (a desktop's popover) or its row (a
 * phone's sheet, ./item-sheet): when, what course, where it came from, and
 * what can be done with it: check it off, open it in ELMS, or (your own
 * task) edit, move a day either way, or delete it.
 */
export function ItemDetails({
  item,
  props,
  via,
  startEditing = false,
  sheet = false,
  onClose,
}: {
  item: TodoItem;
  props: ViewProps;
  via: CheckedVia;
  /** Opened from the menu's Edit: the fields at once. */
  startEditing?: boolean;
  /**
   * A phone's sheet, which titles it: every action a full-width button,
   * the ones a desktop keeps in the task's ⋯ and its right-click menu too.
   */
  sheet?: boolean;
  onClose: () => void;
}) {
  const eastern = useEasternLabel();
  const [editing, setEditing] = useState(startEditing);
  const move = useMoveTask(item);
  const { course, color } = props.look(item);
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
  const facts = (
    <div className="flex flex-col gap-1 text-muted text-xs">
      <p className="tnum">{dueWords(item, props.today, { eastern })}</p>
      <p className="flex min-w-0 items-center gap-1.5">
        {course !== null || item.courseLabel !== null ? (
          <>
            <CourseDot color={color} />
            <CourseName code={course} label={item.courseLabel} />
            <span aria-hidden="true">·</span>
          </>
        ) : null}
        <span className="shrink-0">{SOURCE_WORDS[item.source]}</span>
      </p>
    </div>
  );
  const check = (
    <WithTooltip label={done ? "Put it back on the list" : "Check it off"}>
      <Button
        size={sheet ? "default" : "sm"}
        variant={sheet ? "default" : "outline"}
        className={sheet ? "w-full" : undefined}
        onClick={() => {
          props.onToggle(item, via);
          onClose();
        }}
      >
        {done ? "Mark not done" : "Mark done"}
      </Button>
    </WithTooltip>
  );
  const open = link ? (
    <WithTooltip label="Open it in ELMS, in a new tab">
      <Button
        size={sheet ? "default" : "sm"}
        variant={sheet ? "outline" : "ghost"}
        className={sheet ? "w-full" : undefined}
        render={<a href={link} target="_blank" rel="noopener noreferrer" />}
      >
        <ExternalLink aria-hidden="true" />
        Open in ELMS
      </Button>
    </WithTooltip>
  ) : null;
  if (sheet)
    return (
      <div className="flex flex-col gap-4">
        {facts}
        <div className="flex flex-col gap-2">
          {check}
          {open}
          {item.source === "own" ? (
            <>
              <WithTooltip label="Change its title, date, time or course">
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() => setEditing(true)}
                >
                  Edit
                </Button>
              </WithTooltip>
              {move ? (
                <div className="grid grid-cols-2 gap-2">
                  <WithTooltip label="Move it to the day before">
                    <Button
                      variant="outline"
                      onClick={() => {
                        move(-1);
                        onClose();
                      }}
                    >
                      A day earlier
                    </Button>
                  </WithTooltip>
                  <WithTooltip label="Move it to the day after">
                    <Button
                      variant="outline"
                      onClick={() => {
                        move(1);
                        onClose();
                      }}
                    >
                      A day later
                    </Button>
                  </WithTooltip>
                </div>
              ) : null}
            </>
          ) : null}
          {courseName !== null ? (
            <Button
              variant="outline"
              className="w-full"
              onClick={() => {
                onClose();
                props.onHideCourse(item);
              }}
            >
              <span className="truncate">Hide {courseName}</span>
            </Button>
          ) : null}
        </div>
        {item.source === "own" ? (
          <div className="-mx-4 border-hairline border-t px-4 pt-2">
            <Button
              variant="ghost"
              size="sm"
              className="-ml-3 text-error hover:text-error"
              onClick={() => {
                onClose();
                props.onDeleteTask(item);
              }}
            >
              Delete
            </Button>
          </div>
        ) : null}
      </div>
    );
  return (
    <div className="flex flex-col gap-2">
      <p data-private="" className="emph-title break-words text-sm">
        {item.title}
      </p>
      {facts}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        {check}
        {open}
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
