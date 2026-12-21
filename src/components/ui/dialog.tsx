import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { cn } from "cn";
import type { ComponentProps } from "react";
import { RowSize } from "./list-row";
import { DIALOG_MOTION } from "./popup";
import { focusQuietly } from "./popup-focus";

// The kit's dialog, on Base UI: a 16px card over the page as
// it is (no wash, no scrim), with the same quick pop-in as popovers.
// For things a person chose to open or a key moment offers; never to
// confirm (DESIGN §5: use undo).

function Dialog(props: DialogPrimitive.Root.Props) {
  return <DialogPrimitive.Root {...props} />;
}

// The kit owns a dialog's width, as ProductPage owns a page's: "wide" is for
// a dialog that lays its contents out in columns (the shortcut list).
const DIALOG_WIDTH = { default: "max-w-md", wide: "max-w-2xl" } as const;

function DialogContent({
  className,
  children,
  initialFocus,
  finalFocus,
  size = "default",
  ...props
}: DialogPrimitive.Popup.Props & { size?: keyof typeof DIALOG_WIDTH }) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Backdrop
        data-slot="dialog-overlay"
        className="fixed inset-0 z-50 bg-transparent"
      />
      <DialogPrimitive.Popup
        data-slot="dialog-content"
        initialFocus={focusQuietly(initialFocus)}
        finalFocus={focusQuietly(finalFocus)}
        className={cn(
          "-translate-x-1/2 -translate-y-1/2 fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-32px)] w-[calc(100vw-32px)] overflow-y-auto rounded-2xl bg-popover p-6 text-sm text-fg shadow-pop outline-none ring-1 ring-hairline",
          DIALOG_WIDTH[size],
          DIALOG_MOTION,
          // Centered, so it grows from its middle, not from a trigger.
          "origin-center",
          className,
        )}
        {...props}
      >
        <RowSize size="panel">{children}</RowSize>
      </DialogPrimitive.Popup>
    </DialogPrimitive.Portal>
  );
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("emph-title text-base", className)}
      {...props}
    />
  );
}

function DialogDescription({
  className,
  ...props
}: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn("emph-secondary", className)}
      {...props}
    />
  );
}

/**
 * A dialog's actions, at its foot: they stay in view while a tall dialog's
 * contents scroll under them. For contents that can outgrow the window; a
 * short dialog's actions can simply end it.
 */
function DialogFooter({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "-mx-6 -mb-6 sticky -bottom-6 flex justify-end gap-2 border-hairline border-t bg-popover px-6 py-3",
        className,
      )}
      {...props}
    />
  );
}

export { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle };
