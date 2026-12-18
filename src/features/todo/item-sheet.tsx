import { useRef } from "react";
import { Sheet, SheetTitle } from "~/ui/sheet";
import { ItemDetails } from "./item-details";
import type { ViewProps } from "./todo-lists";
import { closeItemDetails, useTodoWorkbench } from "./workbench-store";

// A phone's item details (docs/design/phone-parity.md, "An item"): a row's
// tap opens them in a sheet, the desktop's popover's words and actions with
// the ones its ⋯ and right-click menu hold (Edit, a day earlier or later,
// Delete) as buttons. One sheet for the page, on the item it was opened on.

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
  return (
    <Sheet
      open={item !== null}
      onOpenChange={(open) => {
        if (!open) closeItemDetails();
      }}
    >
      {shown ? (
        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto overscroll-y-contain px-4 pt-1 pb-6">
          {/* Its title heads what's under it (DESIGN §7.8). */}
          <SheetTitle
            data-private=""
            className="emph-title break-words text-sm"
          >
            {shown.title}
          </SheetTitle>
          <ItemDetails
            key={`${shown.uid} ${details?.editing ? "edit" : "details"}`}
            item={shown}
            props={props}
            via="list"
            sheet
            startEditing={details?.editing ?? false}
            onClose={closeItemDetails}
          />
        </div>
      ) : null}
    </Sheet>
  );
}
