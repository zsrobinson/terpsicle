import type { ComponentProps } from "react";
import { Sheet, SheetTitle } from "~/ui/sheet";

// The grade picker's frame on a phone, headed as a row's own menu is
// (~/ui/action-menu). Its own chunk, so the drawer's code loads with the
// first press, not with Plan (scripts/check-bundle.ts).

export function GradeSheet({
  title,
  children,
  ...props
}: ComponentProps<typeof Sheet> & { title: string }) {
  return (
    <Sheet {...props}>
      <div className="shrink-0 px-4 pt-1.5 pb-2">
        <SheetTitle className="emph-heading text-sm">{title}</SheetTitle>
      </div>
      <div className="min-h-0 overflow-y-auto overscroll-contain px-2 pb-4">
        {children}
      </div>
    </Sheet>
  );
}
