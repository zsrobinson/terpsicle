import type { ReactNode } from "react";
import { Sheet, SheetTitle } from "~/ui/sheet";

// Share on a phone (./share-button): the popover's same things, in the kit's
// sheet, named by its title. Its own module so the sheet loads on first use.

export function ShareSheet({
  open,
  onOpenChange,
  title,
  describedBy,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  /** The note under the link. */
  describedBy: string;
  children: ReactNode;
}) {
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      aria-describedby={describedBy}
    >
      <div className="space-y-3 overflow-y-auto px-4 pt-2 pb-6">
        <SheetTitle className="emph-heading text-base">{title}</SheetTitle>
        {children}
      </div>
    </Sheet>
  );
}
