import { type ReactNode, type RefObject, useEffect, useRef } from "react";
import { taskFieldsOf } from "~/core/todo";
import { ActionSheet } from "~/ui/action-menu";
import { Sheet, SheetTitle } from "~/ui/sheet";
import {
  AddTask,
  type ComposerWeek,
  EditTask,
  leaveTyped,
  stopTask,
  useAddRequest,
} from "./composer";
import { ItemFacts } from "./item-facts";
import { TaskMenuItems } from "./task-menu";
import type { ViewProps } from "./todo-lists";
import {
  closeItemDetails,
  openItemDetails,
  useTodoWorkbench,
} from "./workbench-store";

// What a tap on a phone's row opens (docs/design/phone-parity.md, "An
// item"): the kit's menu sheet, as a section's row opens in Schedule, with
// the item's when and whose under its title and the rows its long press has.
// Edit puts the task's fields in a sheet in its place. One sheet for the
// page, on the item it was opened on.

/**
 * The item's own button in the week's list, which focus goes back to. Found
 * as a sheet closes: a task moved a day has a new one, a deleted one none.
 */
function rowButton(uid: string): HTMLElement | null {
  const rows = document.querySelectorAll<HTMLElement>("[data-item-open]");
  return [...rows].find((row) => row.dataset.itemOpen === uid) ?? null;
}

export function ItemSheet({ props }: { props: ViewProps }) {
  const details = useTodoWorkbench((s) => s.details);
  const item = details
    ? (props.items.find((i) => i.uid === details.uid) ?? null)
    : null;
  // While it slides away, the item it was on (a delete takes it off the list
  // as the sheet goes).
  const last = useRef(item);
  const field = useRef<HTMLTextAreaElement>(null);
  if (item) last.current = item;
  const shown = item ?? last.current;
  const editing = details?.editing ?? false;
  if (!shown) return null;
  const title = (
    <span data-private="" className="break-words">
      {shown.title}
    </span>
  );
  return (
    <>
      <ActionSheet
        open={item !== null && !editing}
        onOpenChange={(open) => {
          // Edit closes it too, and its fields have opened by then.
          if (!open && !useTodoWorkbench.getState().details?.editing)
            closeItemDetails();
        }}
        title={title}
        description={<ItemFacts item={shown} props={props} inLine />}
        opener={() => rowButton(shown.uid)}
        // Edit's fields have the focus.
        finalFocus={() =>
          useTodoWorkbench.getState().details?.editing ? false : null
        }
      >
        <TaskMenuItems
          item={shown}
          props={props}
          via="list"
          onEdit={() => openItemDetails(shown.uid, true)}
        />
      </ActionSheet>
      <TaskSheet
        title="Edit task"
        open={item !== null && editing}
        field={field}
        onClose={closeItemDetails}
        finalFocus={() => rowButton(shown.uid) ?? false}
      >
        <EditTask
          key={shown.uid}
          uid={shown.uid}
          task={taskFieldsOf(shown)}
          week={props.week}
          field={field}
          flush
          onClose={closeItemDetails}
        />
      </TaskSheet>
    </>
  );
}

/** The one form on a phone, in a sheet that sits on the keyboard. */
function TaskSheet({
  title,
  open,
  field,
  onClose,
  finalFocus,
  children,
}: {
  title: string;
  open: boolean;
  field: RefObject<HTMLTextAreaElement | null>;
  onClose: () => void;
  finalFocus?: () => HTMLElement | false;
  children: ReactNode;
}) {
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      initialFocus={field}
      finalFocus={finalFocus}
    >
      <SheetTitle className="emph-title px-4 pt-1 text-base">
        {title}
      </SheetTitle>
      <div className="px-4 pt-1 pb-4">{children}</div>
    </Sheet>
  );
}

/** Adding a task on a phone: from the drawer's +, or a day's. */
export function AddSheet({ week }: { week: ComposerWeek }) {
  const { open, date } = useAddRequest();
  const field = useRef<HTMLTextAreaElement>(null);
  // A request left open as the page closes isn't the next page's.
  useEffect(() => stopTask, []);
  return (
    <TaskSheet
      title="Add a task"
      open={open}
      field={field}
      onClose={() => {
        leaveTyped();
        stopTask();
      }}
    >
      <AddTask week={week} from={date} field={field} flush onAdded={stopTask} />
    </TaskSheet>
  );
}
