import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { cn } from "cn";
import { DIALOG_MOTION } from "./popup";
import { focusQuietly } from "./popup-focus";

// The kit's dialog, on Base UI, as Rhea's: a raised card over the page as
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
          "-translate-x-1/2 -translate-y-1/2 fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-32px)] w-[calc(100vw-32px)] overflow-y-auto grid gap-6 rounded-[min(var(--radius-4xl),24px)] bg-raised p-6 text-sm text-fg shadow-xl outline-none ring-1 ring-fg/5 dark:ring-fg/10",
          DIALOG_WIDTH[size],
          DIALOG_MOTION,
          // Centered, so it grows from its middle, not from a trigger.
          "origin-center",
          className,
        )}
        {...props}
      >
        {children}
      </DialogPrimitive.Popup>
    </DialogPrimitive.Portal>
  );
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("font-medium text-base leading-none", className)}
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

export { Dialog, DialogContent, DialogDescription, DialogTitle };
