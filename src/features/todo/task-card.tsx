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
import { dueTimeLabel, isOverdue, relativeDue } from "~/core/todo";
import { useEasternLabel } from "~/hooks/use-eastern-label";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from "~/ui/popover";
import { RADIUS } from "~/ui/radius";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import { ItemDetails } from "./item-details";
import { TaskContextMenu, TaskMenu } from "./task-menu";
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
 * The ⋯: on hover, keyboard focus or while it's open. Touch has none: what a
 * tap opens has the same actions, and a long press opens the menu.
 */
const CARD_REVEAL =
  "pointer-coarse:hidden opacity-0 group-hover/row:opacity-100 has-focus-visible:opacity-100 has-data-popup-open:opacity-100";

/** The title's button, whose target is the whole card. */
const OPENER = cn(
  "block w-full text-left outline-hidden after:absolute after:inset-0 focus-visible:after:ring-3 focus-visible:after:ring-ring/30",
  RADIUS.rowAfter,
);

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
  color: CourseColor | null;
  /** When it's due; null for a task with no date. */
  time: string | null;
  /** "5pm", where `time` counts down to it: in its tooltip, and read out. */
  exact?: string | null;
  /** A click on a counted-down time, which is over the title's target. */
  onTime?: () => void;
  /** The time says "ET", where there's room: the details always do. */
  zone?: boolean;
  overdue?: boolean;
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
        "transition-colors",
        done ? "bg-hover-weak ring-transparent" : "bg-bg ring-hairline",
        className,
      )}
    >
      {checkbox}
      <div className="min-w-0">{open ? open(words) : words}</div>
      {meta ? (
        // One line at every width. In a narrow column the space around the
        // dot gives way first, then "ET" goes, whole; the course and the
        // time stay.
        <p
          id={factsId}
          className="@max-[980px]/week:-mx-0.5 col-span-2 mt-0.5 flex h-4 min-w-0 items-center text-muted text-xs"
        >
          {named ? (
            <>
              {/* The dot is under the box's middle. */}
              <span
                aria-hidden="true"
                className="w-1 shrink-[99] @max-[980px]/week:w-1.5"
              />
              <CourseDot color={color} />
              <span
                aria-hidden="true"
                className="w-2.5 min-w-0.5 shrink-[99]"
              />
              <span
                className={cn(
                  "flex",
                  course === null ? "min-w-0 shrink-[9]" : "shrink-0",
                  time !== null && "mr-1",
                )}
              >
                <CourseName code={course} label={label} />
              </span>
            </>
          ) : (
            <span
              aria-hidden="true"
              className="w-5.5 shrink-0 @max-[980px]/week:w-6"
            />
          )}
          {time === null ? null : (
            <span
              className={cn(
                "tnum flex h-4 min-w-0 flex-wrap gap-x-1 overflow-hidden whitespace-nowrap",
                overdue && "text-warn",
              )}
            >
              {exact === null ? (
                <span>{time}</span>
              ) : (
                <WithTooltip label={`Due today at ${exact}`} side="bottom">
                  {/* biome-ignore lint/a11y/noStaticElementInteractions: over the card's one target so its tooltip opens; the title's button is the keyboard's way */}
                  {/* biome-ignore lint/a11y/useKeyWithClickEvents: as above */}
                  <span
                    className="relative z-10 cursor-pointer"
                    onClick={onTime}
                  >
                    <span>{time}</span>
                    <span className="sr-only">, at {exact}</span>
                  </span>
                </WithTooltip>
              )}
              {zone ? <span> ET</span> : null}
              {overdue ? <span className="sr-only">, overdue</span> : null}
            </span>
          )}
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
}: {
  item: TodoItem;
  props: ViewProps;
  roomy?: boolean;
}) {
  const eastern = useEasternLabel();
  const done = props.done.has(item.uid);
  const { course, color } = props.look(item);
  const overdue = !done && isOverdue(item, props.now, props.today);
  // In a list there's room to count the hours on the day itself.
  const relative =
    roomy && !done ? relativeDue(item, props.now, props.today) : null;
  const via = roomy ? "list" : "week";
  const justChecked = useCheckHere(item.uid, roomy);
  const [shown, setShown] = useState<"details" | "edit" | null>(null);
  const face = useRef<HTMLLIElement>(null);
  const factsId = useId();
  // A phone opens the page's one details sheet (./item-sheet); a pointer,
  // a popover on the card.
  const sheet = props.openDetails;
  const edit = () =>
    sheet ? openItemDetails(item.uid, true) : setShown("edit");
  const card = (
    <TaskContextMenu item={item} props={props} via={via} onEdit={edit}>
      <TaskFace
        ref={face}
        data-testid="todo-chip"
        title={item.title}
        done={done}
        course={course}
        label={item.courseLabel}
        color={color}
        overdue={overdue}
        roomy={roomy}
        className={
          done
            ? "hover:bg-hover has-data-popup-open:bg-hover"
            : "hover:bg-hover-weak has-data-popup-open:bg-hover-weak"
        }
        time={item.dueDate === null ? null : (relative ?? dueTimeLabel(item))}
        exact={relative === null ? null : dueTimeLabel(item, { eastern })}
        onTime={() => (sheet ? sheet(item) : setShown("details"))}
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
              <UndoCheck title={item.title} done={justChecked.done} />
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
                      "-z-10 absolute inset-0",
                      done ? "bg-hover" : "bg-hover-weak",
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
      open={shown !== null}
      onOpenChange={(open) => setShown(open ? "details" : null)}
    >
      <PopoverAnchor virtualRef={face} />
      {card}
      <PopoverContent className="w-80 max-w-[calc(100vw-16px)]">
        <ItemDetails
          key={shown ?? "closed"}
          item={item}
          props={props}
          via={via}
          startEditing={shown === "edit"}
          onClose={() => setShown(null)}
        />
      </PopoverContent>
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
