import { cn } from "cn";
import { ExternalLink, Undo2 } from "lucide-react";
import { type ComponentProps, type ReactNode, useEffect } from "react";
import type {
  CourseCode,
  CourseColor,
  TodoItem,
  TodoItemSource,
} from "~/core/schema";
import { dueTimeLabel, isElmsUrl } from "~/core/todo";
import { tintStyle } from "~/features/calendar/tint";
import { useEasternLabel } from "~/hooks/use-eastern-label";
import { modKey } from "~/lib/shortcuts";
import { Checkbox } from "~/ui/checkbox";
import { ListRow } from "~/ui/list-row";
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";
import { trackRow, undoJustChecked, useJustChecked } from "./just-checked";

// One deadline (docs/V3.md §3.9): a checkbox, the title, its course (tinted
// with the scheduler's color), the due time, where it came from, and a link
// to it in ELMS. Titles and course names come from professors and ELMS:
// plain text only, and `data-private`.

/** Where an item came from, under its title. */
export const SOURCE_WORDS: Record<TodoItemSource, string> = {
  elms: "From ELMS",
  file: "From a file",
  own: "Yours",
};

/**
 * A row's action at the end of its column, reaching into the list's gutter
 * as the day band's + does (its band's `pr-1`), so the two line up.
 */
const ACTION_END = "-mr-3 ml-auto flex";

/** A 44px target on phones, a compact one with a pointer. */
const TARGET = "flex size-11 shrink-0 items-center justify-center md:size-8";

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
      className={cn(TARGET, className)}
    />
  );
}

/** The course, tinted when there's a code; the ELMS course name, neutral, when there isn't. */
export function CourseTag({
  code,
  label,
  color,
}: {
  code: CourseCode | null;
  label: string | null;
  color: CourseColor | null;
}) {
  if (code !== null && color !== null)
    return (
      <span
        style={tintStyle(color)}
        className={cn(
          "ident shrink-0 border px-1.5 font-medium text-xs",
          RADIUS.control,
        )}
      >
        {code}
      </span>
    );
  if (code !== null)
    return <span className="ident shrink-0 font-medium text-xs">{code}</span>;
  if (label === null) return null;
  return (
    <span
      data-private=""
      className={cn(
        "min-w-0 max-w-[16rem] truncate bg-hover px-1.5 text-xs",
        RADIUS.control,
      )}
    >
      {label}
    </span>
  );
}

export function TodoItemRow({
  item,
  done,
  course,
  color,
  when,
  relative,
  onToggle,
  onOpen,
  menu,
  preview = false,
  showCourse = true,
  haptic = false,
  arrive = false,
  ...row
}: Omit<ComponentProps<"li">, "children" | "color"> & {
  item: TodoItem;
  done: boolean;
  /** The code it's filed under (re-matched against the person's plans). */
  course: CourseCode | null;
  color: CourseColor | null;
  /** The due words; defaults to the time alone ("11:59pm"), or nothing for no date. */
  when?: string;
  /**
   * Due today at a time: "Due in 3 hours" or, quietly, "Due 2 hours ago",
   * in the time's place, with the time in its tooltip.
   */
  relative?: string | null;
  onToggle?: () => void;
  /**
   * A phone's tap on the row: its details sheet. The title is the button,
   * and the whole row its target, but for the check and the row's action.
   */
  onOpen?: () => void;
  /** An own task's Edit and Delete, in the link's place (not with `onOpen`). */
  menu?: ReactNode;
  /** The front door's sample: nothing to press. */
  preview?: boolean;
  /** Off under a course's own heading. */
  showCourse?: boolean;
  /** Its check ticks on iPhone: it finishes its course's week. */
  haptic?: boolean;
  /** Settles in as it arrives (`ListRow`'s `arrive`). */
  arrive?: boolean;
}) {
  const link = item.link !== null && isElmsUrl(item.link) ? item.link : null;
  const eastern = useEasternLabel();
  // A check here shows its Undo here (./just-checked), not in a toast.
  useEffect(
    () => (preview ? undefined : trackRow(item.uid)),
    [item.uid, preview],
  );
  const justChecked = useJustChecked((s) =>
    s.current?.uid === item.uid ? s.current : null,
  );
  // Under "No date", the heading already says it.
  const time =
    when ?? (item.dueDate === null ? null : dueTimeLabel(item, { eastern }));
  // Flush with the page's column, the kit's row. The checkbox's and the
  // link's targets reach into the row's padding, so a phone gets 44px
  // without a taller row.
  return (
    <ListRow
      // A context menu's trigger props and ref (./task-menu).
      {...(row as ComponentProps<"div">)}
      as="li"
      arrive={arrive}
      align="start"
      data-testid="todo-item"
      className={cn("mx-0 px-0", onOpen && "relative")}
      lead={
        <TodoCheckbox
          title={item.title}
          done={done}
          onToggle={onToggle}
          sample={preview}
          haptic={haptic}
          className={cn(
            "-my-3 -mr-2 -ml-3 md:-my-1.5 md:-mr-1.5 md:-ml-2",
            // Over the title's target, which spans the row.
            onOpen && "relative z-10",
          )}
        />
      }
      secondary={
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {showCourse ? (
            <CourseTag code={course} label={item.courseLabel} color={color} />
          ) : null}
          {relative ? (
            <WithTooltip
              label={`Due today at ${dueTimeLabel(item, { eastern })}`}
            >
              <time dateTime={item.dueAt ?? undefined} className="tnum">
                {relative}
                <span className="sr-only">
                  , at {dueTimeLabel(item, { eastern })}
                </span>
              </time>
            </WithTooltip>
          ) : time ? (
            <span className="tnum">{time}</span>
          ) : null}
          {/* Only a file's items say where they came from: they don't
              update (an item's details say it for every one). */}
          {item.source === "file" ? (
            <span>{SOURCE_WORDS[item.source]}</span>
          ) : null}
        </span>
      }
      action={withUndo(
        justChecked,
        item.title,
        // A phone's row opens its details, which have Open in ELMS and an
        // own task's Edit and Delete: its title gets the room instead.
        onOpen ? undefined : menu && !preview ? (
          <span className={ACTION_END}>{menu}</span>
        ) : link && !preview ? (
          <WithTooltip label="Open in ELMS">
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Open ${item.title} in ELMS`}
              className={cn(
                // 28px with a pointer, as the day band's + is.
                "flex size-11 shrink-0 items-center justify-center md:size-7",
                ACTION_END,
                "-my-3 text-muted transition-colors hover:bg-hover hover:text-fg md:-my-1.5",
              )}
            >
              <ExternalLink size={14} aria-hidden="true" />
            </a>
          </WithTooltip>
        ) : undefined,
      )}
    >
      {onOpen && !preview ? (
        <WithTooltip label="Details">
          <button
            type="button"
            data-private=""
            aria-haspopup="dialog"
            onClick={onOpen}
            className={cn(
              // The whole row opens the details, except the check's own
              // 44px target: the overlay starts where the title does (the
              // check's 24px column and the row's 12px gap), so the two
              // never overlap.
              "block w-full break-words text-left font-medium after:absolute after:inset-y-0 after:right-0 after:left-9",
              done ? "text-muted line-through" : "text-fg",
            )}
          >
            {item.title}
          </button>
        </WithTooltip>
      ) : (
        <p
          data-private=""
          className={cn(
            "break-words font-medium",
            done ? "text-muted line-through" : "text-fg",
          )}
        >
          {item.title}
        </p>
      )}
    </ListRow>
  );
}

/**
 * The row's action with Undo before it, while its check is the latest
 * (owner's pick 10C): the check's own Undo, at the end of its row.
 */
function withUndo(
  justChecked: { done: boolean } | null,
  title: string,
  action: ReactNode,
): ReactNode {
  if (!justChecked) return action;
  return (
    // Over the title's row-wide target on a phone, as the check is.
    <span
      className={cn(
        "relative z-10 ml-auto flex items-center gap-1",
        // Into the gutter, as ACTION_END is, when Undo is the end.
        action ? undefined : "-mr-3",
      )}
    >
      <WithTooltip
        label={
          justChecked.done ? "Put it back on the list" : "Mark it done again"
        }
        shortcut={modKey("Z")}
      >
        <button
          type="button"
          onClick={() => undoJustChecked()}
          aria-label={`Undo: ${title}`}
          className={cn(
            "-my-3 flex h-11 shrink-0 items-center gap-1.5 px-2.5 font-medium text-sm text-fg transition-colors hover:bg-hover md:-my-1.5 md:h-7 md:text-xs",
            RADIUS.control,
          )}
        >
          <Undo2 size={13} aria-hidden="true" />
          Undo
        </button>
      </WithTooltip>
      {action}
    </span>
  );
}
