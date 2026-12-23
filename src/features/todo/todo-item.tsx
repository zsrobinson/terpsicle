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
import { ListRow, ROW_COVER } from "~/ui/list-row";
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";
import { type JustChecked, trackRow, useJustChecked } from "./todo-undo";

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

/**
 * The checkbox's 16px in a row's first line, its target (44px on phones)
 * centered over it and taking no room of its own.
 */
export function RowCheckbox(props: ComponentProps<typeof TodoCheckbox>) {
  return (
    <span className="relative z-10 mt-0.5 block size-4">
      <TodoCheckbox
        {...props}
        className="-translate-x-1/2 -translate-y-1/2 absolute top-1/2 left-1/2"
      />
    </span>
  );
}

/**
 * A course's dot in its tint, or a gray one for what has no course. While a
 * course's color isn't known yet (undefined), only the dot's place.
 */
export function CourseDot({
  color,
  className,
}: {
  color: CourseColor | null | undefined;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "block size-2 shrink-0",
        RADIUS.dot,
        color === null && "bg-hairline-strong",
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
 * (./todo-undo); null otherwise. `tracked` is off for a card too narrow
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
export function UndoCheck({
  title,
  check,
}: {
  title: string;
  check: JustChecked;
}) {
  return (
    <WithTooltip
      label={check.done ? "Put it back on the list" : "Mark it done again"}
      shortcut={modKey("Z")}
    >
      <Button
        variant="ghost"
        size="xs"
        onClick={check.undo}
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
  onOpen,
  menu,
  ...row
}: Omit<ComponentProps<"li">, "children"> & {
  item: TodoItem;
  done: boolean;
  haptic: boolean;
  onToggle: () => void;
  /** Opens its form. */
  onOpen: () => void;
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
        <RowCheckbox
          title={item.title}
          done={done}
          onToggle={onToggle}
          haptic={haptic}
        />
      }
      trail={
        justChecked ? (
          <span className="-my-0.5 block">
            <UndoCheck title={item.title} check={justChecked} />
          </span>
        ) : undefined
      }
      menu={menu}
    >
      <button
        type="button"
        data-private=""
        onClick={onOpen}
        className={cn(
          "block w-full break-words text-left text-sm",
          ROW_COVER,
          done ? "text-muted line-through" : "text-fg",
        )}
      >
        {item.title}
      </button>
    </ListRow>
  );
}
