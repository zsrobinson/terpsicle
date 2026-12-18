import { useRef } from "react";
import { taskFieldsOf } from "~/core/todo";
import { ActionSheet } from "~/ui/action-menu";
import { Sheet, SheetTitle } from "~/ui/sheet";
import { ItemFacts } from "./item-facts";
import { TaskEditor } from "./task-form";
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
      <Sheet
        open={item !== null && editing}
        onOpenChange={(open) => {
          if (!open) closeItemDetails();
        }}
        finalFocus={() => rowButton(shown.uid) ?? false}
      >
        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto overscroll-y-contain px-4 pt-1 pb-6">
          {/* Its title heads what's under it (DESIGN §7.8). */}
          <SheetTitle className="emph-title text-sm">{title}</SheetTitle>
          <TaskEditor
            key={shown.uid}
            uid={shown.uid}
            initial={taskFieldsOf(shown)}
            courses={props.taskCourses}
            today={props.today}
            stacked
            onClose={closeItemDetails}
          />
        </div>
      </Sheet>
    </>
  );
}
