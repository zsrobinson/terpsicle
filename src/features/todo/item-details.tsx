import { useRef } from "react";
import type { TodoItem } from "~/core/schema";
import { isElmsUrl, taskFieldsOf } from "~/core/todo";
import { Button } from "~/ui/button";
import { OUTSIDE_TAB, OutsideArrow } from "~/ui/outside-link";
import { PopoverContent } from "~/ui/popover";
import { WithTooltip } from "~/ui/tooltip";
import { EditTask } from "./composer";
import { ItemFacts } from "./item-facts";
import { TaskMenu } from "./task-menu";
import type { CheckedVia, ViewProps } from "./todo-lists";

/**
 * One of your own tasks, opened: the form it was added with, over its card or
 * row, with the ⋯ its card has.
 */
export function EditPopover({
  item,
  props,
  onClose,
}: {
  item: TodoItem;
  props: ViewProps;
  onClose: () => void;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  return (
    <PopoverContent
      aria-label={item.title}
      initialFocus={field}
      className="w-88 max-w-[calc(100vw-16px)] p-0"
    >
      <EditTask
        uid={item.uid}
        task={taskFieldsOf(item)}
        week={props.week}
        field={field}
        end={
          <TaskMenu
            item={item}
            props={props}
            via="list"
            onDelete={() => {
              onClose();
              props.onDeleteTask(item);
            }}
          />
        }
        onClose={onClose}
      />
    </PopoverContent>
  );
}

/**
 * What came from ELMS or a file, opened: when, what course, where it came
 * from, and what can be done with it: check it off, or open it in ELMS. A
 * phone has them in its menu sheet (./item-sheet).
 */
export function DetailsPopover({
  item,
  props,
  via,
  onClose,
}: {
  item: TodoItem;
  props: ViewProps;
  via: CheckedVia;
  onClose: () => void;
}) {
  const { course } = props.look(item);
  const courseName = course ?? item.courseLabel;
  const done = props.done.has(item.uid);
  const link = item.link !== null && isElmsUrl(item.link) ? item.link : null;
  return (
    <PopoverContent className="flex w-80 max-w-[calc(100vw-16px)] flex-col gap-2">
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
        {courseName !== null ? (
          // Hiding its course is in its card's own ⋯, which touch doesn't have.
          <span className="pointer-fine:hidden">
            <TaskMenu item={item} props={props} via={via} />
          </span>
        ) : null}
      </div>
    </PopoverContent>
  );
}
