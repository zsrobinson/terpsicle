import { cn } from "cn";
import { Undo2 } from "lucide-react";
import { type ComponentProps, type ReactNode, useEffect } from "react";
import { courseColorTokens } from "~/core/color";
import type {
  CourseCode,
  CourseColor,
  TodoItem,
  TodoItemSource,
} from "~/core/schema";
import { modKey } from "~/lib/shortcuts";
import { Button } from "~/ui/button";
import { Checkbox } from "~/ui/checkbox";
import { ListRow } from "~/ui/list-row";
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";
import {
  type JustChecked,
  trackRow,
  undoJustChecked,
  useJustChecked,
} from "./just-checked";

// What a deadline is made of wherever it shows (docs/V3.md §3.9): its
// checkbox, its course's dot and code, and its check's Undo; and a task
// with no date as a row of the panel. On the week it's a card (./task-card).
// Titles and course names come from professors and ELMS: plain text only,
// and `data-private`.

/** Where an item came from, in its details. */
export const SOURCE_WORDS: Record<TodoItemSource, string> = {
  elms: "From ELMS",
  file: "From a file",
  own: "Yours",
};

export function TodoCheckbox({
  title,
  done,
  onToggle,
  sample = false,
  haptic = false,
  className,
}: {
  title: string;
  done: boolean;
  onToggle?: () => void;
  /** The front door's sample: it can't be checked, and says why. */
  sample?: boolean;
  /** Ticks on iPhone: the check that finishes its course's week. */
  haptic?: boolean;
  className?: string;
}) {
  // The label is the target (44px on phones); the box inside is the control.
  return (
    <Checkbox
      tooltip={
        sample
          ? "A sample. Sign in to check off your own."
          : done
            ? "Mark as not done"
            : "Mark done"
      }
      checked={done}
      disabled={sample}
      haptic={haptic && !done}
      aria-label={sample ? `Sample: ${title}` : `Done: ${title}`}
      onChange={() => onToggle?.()}
      className={cn(
        "flex size-11 shrink-0 items-center justify-center md:size-8",
        // The box gives under the press and springs back as the check draws.
        "[&>input]:transition-[scale,box-shadow] [&>input]:duration-(--dur-base) [&>input]:ease-spring [&>input]:active:scale-80",
        className,
      )}
    />
  );
}

/** A course's dot in its tint, or a gray one for what has no course. */
export function CourseDot({
  color,
  className,
}: {
  color: CourseColor | null;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "block size-2 shrink-0",
        RADIUS.dot,
        !color && "bg-hairline-strong",
        className,
      )}
      style={
        color
          ? { backgroundColor: `var(--${courseColorTokens(color).dot})` }
          : undefined
      }
    />
  );
}

/** An item's course: its code, or ELMS's name for a course without one. */
export function CourseName({
  code,
  label,
}: {
  code: CourseCode | null;
  label: string | null;
}) {
  if (code !== null) return <span className="ident">{code}</span>;
  if (label === null) return null;
  return (
    <span data-private="" className="min-w-0 max-w-full truncate">
      {label}
    </span>
  );
}

/**
 * This item's check, while it's the latest and its row says so with Undo
 * (./just-checked); null otherwise. `tracked` is off for a card too narrow
 * for an Undo: its check gets a toast.
 */
export function useCheckHere(
  uid: string,
  tracked: boolean,
): JustChecked | null {
  useEffect(() => (tracked ? trackRow(uid) : undefined), [uid, tracked]);
  return useJustChecked((s) =>
    tracked && s.current?.uid === uid ? s.current : null,
  );
}

/** The check's own Undo, at the end of its row. */
export function UndoCheck({ title, done }: { title: string; done: boolean }) {
  return (
    <WithTooltip
      label={done ? "Put it back on the list" : "Mark it done again"}
      shortcut={modKey("Z")}
    >
      <Button
        variant="ghost"
        size="xs"
        onClick={() => undoJustChecked()}
        aria-label={`Undo: ${title}`}
        className="relative z-10"
      >
        <Undo2 aria-hidden="true" />
        Undo
      </Button>
    </WithTooltip>
  );
}

/** A task with no date, one row of the panel. */
export function TaskRow({
  item,
  done,
  haptic,
  onToggle,
  menu,
  ...row
}: Omit<ComponentProps<"li">, "children"> & {
  item: TodoItem;
  done: boolean;
  haptic: boolean;
  onToggle: () => void;
  /** Its ⋯. */
  menu: ReactNode;
}) {
  const justChecked = useCheckHere(item.uid, true);
  return (
    <ListRow
      // A context menu's trigger props and ref (./task-menu).
      {...(row as ComponentProps<"div">)}
      as="li"
      align="start"
      data-testid="todo-item"
      className="gap-2"
      lead={
        <TodoCheckbox
          title={item.title}
          done={done}
          onToggle={onToggle}
          haptic={haptic}
          className="-m-3.5 mt-[-0.75rem] md:-m-2 md:-mt-1.5"
        />
      }
      trail={
        justChecked ? (
          <span className="-my-0.5 block">
            <UndoCheck title={item.title} done={justChecked.done} />
          </span>
        ) : undefined
      }
      menu={menu}
    >
      <p
        data-private=""
        className={cn(
          "break-words text-sm",
          done ? "text-muted line-through" : "text-fg",
        )}
      >
        {item.title}
      </p>
    </ListRow>
  );
}
