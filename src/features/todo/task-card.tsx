import { cn } from "cn";
import {
  type ComponentProps,
  type ReactNode,
  type Ref,
  useId,
  useRef,
  useState,
} from "react";
import type { CourseCode, CourseColor, TodoItem } from "~/core/schema";
import {
  dueTimeLabel,
  isOverdue,
  relativeDue,
  weekdayShort,
} from "~/core/todo";
import { useEasternLabel } from "~/hooks/use-eastern-label";
import { ROW_COVER, ROW_REVEAL } from "~/ui/list-row";
import { Popover, PopoverAnchor, PopoverTrigger } from "~/ui/popover";
import { RADIUS } from "~/ui/radius";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import { useArrival } from "./arrival";
import { clearEdits } from "./composer";
import { DetailsPopover, EditPopover } from "./item-details";
import { TaskContextMenu, TaskMenu, taskRowId } from "./task-menu";
import {
  CourseDot,
  CourseName,
  RowCheckbox,
  UndoCheck,
  useCheckHere,
} from "./todo-item";
import type { ViewProps } from "./todo-lists";
import { openItemDetails } from "./workbench-store";

// The one task card: on the week's board, in its days' list, and in the
// signed-out page's example. Paper with a hairline; the box, the title, and
// under it the course's dot, its code and the time. The course's color is
// the dot alone, so a full week stays calm.

/**
 * A card's box. Its edge is a ring inside it, so its contents sit 8px from
 * the outside and a day's name can line up with the checkboxes under it.
 */
const CARD = cn(
  "group/row relative grid grid-cols-[1rem_minmax(0,1fr)] gap-x-1.5 p-2 ring-1 ring-inset @max-[980px]/week:p-1.5",
  RADIUS.control,
);

/**
 * The ⋯: while its card is in use. Touch has none: what a tap opens has the
 * same actions, and a long press opens the menu.
 */
const CARD_REVEAL = cn("pointer-coarse:hidden", ROW_REVEAL);

/** The title's button, whose target is the whole card. */
const OPENER = cn("block w-full text-left", ROW_COVER);

/** How a card looks, for the real one and the sample's. */
export function TaskFace({
  title,
  done,
  course,
  label = null,
  color,
  time,
  exact = null,
  onTime,
  zone = false,
  overdue = false,
  late = false,
  roomy = false,
  checkbox,
  factsId,
  open,
  end,
  className,
  ref,
  ...rest
}: Omit<ComponentProps<"li">, "children" | "color" | "title" | "ref"> & {
  title: string;
  done: boolean;
  course: CourseCode | null;
  /** ELMS's name for the course, when there's no code. */
  label?: string | null;
  color: CourseColor | null | undefined;
  /** When it's due; null for a task with no date. */
  time: string | null;
  /** "5pm", where `time` counts down to it: in its tooltip, and read out. */
  exact?: string | null;
  /** A click on a counted-down time, which is over the title's target. */
  onTime?: () => void;
  /** The time says "ET": for a reader whose clock isn't New York's. */
  zone?: boolean;
  overdue?: boolean;
  /** Its list is headed "Overdue", so the card needn't say it again. */
  late?: boolean;
  /** In a list as wide as the page: the ⋯ has room of its own. */
  roomy?: boolean;
  checkbox: ReactNode;
  /** The line under the title, for the title's button to be described by. */
  factsId?: string;
  /** Wraps the title in the button that opens the details. */
  open?: (title: ReactNode) => ReactNode;
  /** Undo and the ⋯. */
  end?: ReactNode;
  ref?: Ref<HTMLLIElement>;
}) {
  const named = course !== null || label !== null;
  const meta = named || time !== null;
  const words = (
    <span
      data-private=""
      className={cn(
        "line-clamp-2 break-words text-sm",
        done ? "text-muted line-through" : "font-medium",
      )}
    >
      {title}
    </span>
  );
  return (
    <li
      {...rest}
      ref={ref}
      className={cn(
        CARD,
        roomy && "grid-cols-[1rem_minmax(0,1fr)_auto]",
        !meta && "items-center",
        // A finger's press fades out. Under a pointer the paper goes at
        // once: fading, it hid the list's fill arriving beneath it.
        "pointer-coarse:transition-colors",
        // Done is the struck, muted title on the same paper: a fill is the
        // pointer's and the menu's, and gray here read as a hover.
        "bg-bg ring-hairline",
        className,
      )}
    >
      {checkbox}
      <div className="min-w-0">{open ? open(words) : words}</div>
      {meta ? (
        // The card's own two columns: the dot centred under the box, and
        // the code and the time on the title's edge, at every width. One
        // line where it fits; as the column narrows the time goes under
        // the course, then "ET" under the time.
        <p
          id={factsId}
          className="col-span-2 mt-0.5 grid min-w-0 grid-cols-subgrid text-muted text-xs"
        >
          {named ? (
            <CourseDot color={color} className="mt-1 justify-self-center" />
          ) : null}
          <span className="col-start-2 flex min-w-0 flex-wrap gap-x-1.5">
            {named ? <CourseName code={course} label={label} /> : null}
            {time === null ? null : (
              // Overdue is said, not only colored: its own word, as the code and the time are, no dot
              // to leave behind. With the time it's one piece, which takes
              // a line of its own before it breaks in two.
              <span
                className={cn(
                  "tnum flex min-w-0 flex-wrap gap-x-1",
                  overdue && cn("bg-warn-soft px-1 text-warn", RADIUS.mark),
                )}
              >
                {overdue && !late ? <span>Overdue</span> : null}
                {exact === null ? (
                  <span className="whitespace-nowrap">{time}</span>
                ) : (
                  <WithTooltip label={`Due today at ${exact}`} side="bottom">
                    {/* biome-ignore lint/a11y/noStaticElementInteractions: over the card's one target so its tooltip opens; the title's button is the keyboard's way */}
                    {/* biome-ignore lint/a11y/useKeyWithClickEvents: as above */}
                    <span
                      className="relative z-10 cursor-pointer whitespace-nowrap"
                      onClick={onTime}
                    >
                      <span>{time}</span>
                      <span className="sr-only">, at {exact}</span>
                    </span>
                  </WithTooltip>
                )}
                {zone ? " ET" : null}
              </span>
            )}
          </span>
        </p>
      ) : null}
      {end ? (
        <div
          className={cn(
            "flex items-center gap-1",
            roomy
              ? cn(
                  "-my-1 -mr-1 col-start-3 row-start-1 self-center",
                  meta && "row-span-2",
                )
              : // Over the title's end, so the title has the card's width.
                "absolute top-1 right-1",
          )}
        >
          {end}
        </div>
      ) : null}
    </li>
  );
}

export function TaskCard({
  item,
  props,
  roomy = false,
  dated = false,
}: {
  item: TodoItem;
  props: ViewProps;
  roomy?: boolean;
  /** Under "Overdue", not under its day: the day's with its time. */
  dated?: boolean;
}) {
  const eastern = useEasternLabel();
  const done = props.done.has(item.uid);
  const { course, color } = props.look(item);
  const overdue = !done && isOverdue(item, props.now, props.today);
  // In a list there's room to count down the hours on the day itself. Once
  // it's late, it says "Overdue 8pm" as the week's columns do.
  const relative =
    roomy && !done && !overdue
      ? relativeDue(item, props.now, props.today)
      : null;
  const via = roomy ? "list" : "week";
  const justChecked = useCheckHere(item.uid, roomy);
  const [open, setOpen] = useState(false);
  const face = useRef<HTMLLIElement>(null);
  useArrival(item.uid, face);
  const factsId = useId();
  // A phone opens the page's one details sheet (./item-sheet); a pointer,
  // a popover on the card.
  const sheet = props.openDetails;
  const edit = () => (sheet ? openItemDetails(item.uid, true) : setOpen(true));
  const card = (
    <TaskContextMenu item={item} props={props} via={via} onEdit={edit}>
      <TaskFace
        data-item={item.uid}
        ref={face}
        data-testid="todo-chip"
        data-glide-item=""
        title={item.title}
        done={done}
        course={course}
        label={item.courseLabel}
        color={color}
        overdue={overdue}
        roomy={roomy}
        className="scroll-mt-12 scroll-mb-4 hover:bg-hover menu-open:bg-hover-weak"
        late={dated}
        time={
          item.dueDate === null
            ? null
            : dated
              ? `${weekdayShort(item.dueDate)}, ${dueTimeLabel(item)}`
              : (relative ?? dueTimeLabel(item))
        }
        exact={relative === null ? null : dueTimeLabel(item, { eastern })}
        onTime={() => (sheet ? sheet(item) : setOpen(true))}
        zone={eastern && relative === null && item.dueAt !== null}
        factsId={factsId}
        checkbox={
          <RowCheckbox
            title={item.title}
            done={done}
            onToggle={() => props.onToggle(item, via)}
            haptic={props.finishes(item)}
          />
        }
        open={(title) =>
          sheet ? (
            <button
              type="button"
              aria-haspopup="dialog"
              data-item-open={item.uid}
              data-row-of={taskRowId(item)}
              aria-describedby={factsId}
              onClick={() => sheet(item)}
              className={OPENER}
            >
              {title}
            </button>
          ) : (
            <PopoverTrigger
              render={
                <button
                  type="button"
                  data-item-open={item.uid}
                  aria-describedby={factsId}
                  className={OPENER}
                />
              }
            >
              {title}
            </PopoverTrigger>
          )
        }
        end={
          <>
            {justChecked ? (
              <UndoCheck title={item.title} check={justChecked} />
            ) : null}
            {sheet ? null : (
              <span
                className={cn(
                  "relative z-10",
                  CARD_REVEAL,
                  // Paper under it, so the title's end doesn't show through.
                  !roomy && cn("bg-bg", RADIUS.control),
                )}
              >
                {/* The card's own hover, over that paper. */}
                {roomy ? null : (
                  <span
                    aria-hidden="true"
                    className={cn(
                      "-z-10 absolute inset-0 bg-hover-weak",
                      RADIUS.control,
                    )}
                  />
                )}
                <TaskMenu
                  item={item}
                  props={props}
                  via={via}
                  onEdit={edit}
                  size={roomy ? "icon-sm" : "icon-xs"}
                />
              </span>
            )}
          </>
        }
      />
    </TaskContextMenu>
  );
  if (sheet) return card;
  return (
    <Popover
      open={open}
      onOpenChange={(next, { reason }) => {
        if (reason === "escape-key") clearEdits(item.uid);
        setOpen(next);
      }}
    >
      <PopoverAnchor virtualRef={face} />
      {card}
      {item.source === "own" ? (
        <EditPopover item={item} props={props} onClose={() => setOpen(false)} />
      ) : (
        <DetailsPopover
          item={item}
          props={props}
          via={via}
          onClose={() => setOpen(false)}
        />
      )}
    </Popover>
  );
}

/** A card on its way, in the card's own shape. */
export function TaskCardSkeleton() {
  return (
    <div aria-hidden="true" className={cn(CARD, "ring-hairline")}>
      <Skeleton className="mt-0.5 size-4" />
      <div className="flex min-w-0 flex-col">
        <span className="flex h-5 items-center">
          <Skeleton className="h-3 w-4/5" />
        </span>
        <span className="mt-0.5 flex h-4 items-center">
          <Skeleton className="h-2.5 w-3/5" />
        </span>
      </div>
    </div>
  );
}
