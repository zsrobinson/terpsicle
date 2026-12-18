import type { ReactNode } from "react";
import { Sheet, SheetTitle } from "~/ui/sheet";

// "What's allowed" on a phone. Its own file, so the drawer loads with the
// first sheet and Chat's first page never waits for it
// (scripts/check-bundle.ts).

export function AllowedSheet({
  open,
  onOpenChange,
  title,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** The line under the title, then the rules. */
  children: ReactNode;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto px-4 pt-1 pb-6 text-sm">
        <SheetTitle className="-mb-2 font-semibold text-base tracking-tight">
          {title}
        </SheetTitle>
        {children}
      </div>
    </Sheet>
  );
}
