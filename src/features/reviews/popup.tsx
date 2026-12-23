import type { ReactNode } from "react";
import { useIsMobile } from "~/hooks/use-media-query";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "~/ui/dialog";
import { Sheet, SheetTitle } from "~/ui/sheet";
import { useBackCloses } from "~/ui/use-back-closes";

// Writing and reporting both open here: the kit's dialog over the page, its
// sheet on a phone. What you were reading stays where it was, under it.

export function ReviewsPopup({
  title,
  about,
  onClose,
  children,
}: {
  title: string;
  /** Who and what it's about, under the title. */
  about: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  const phone = useIsMobile();
  useBackCloses(phone, onClose);
  const change = (open: boolean) => {
    if (!open) onClose();
  };
  if (phone)
    return (
      <Sheet open onOpenChange={change}>
        <div className="flex min-h-0 flex-col gap-4 overflow-y-auto overscroll-y-contain px-4 pt-1 pb-4">
          <div>
            <SheetTitle className="emph-title text-base">{title}</SheetTitle>
            <p className="emph-secondary text-sm">{about}</p>
          </div>
          {children}
        </div>
      </Sheet>
    );
  return (
    <Dialog open onOpenChange={change}>
      <DialogContent>
        <div className="flex flex-col gap-4">
          <div>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{about}</DialogDescription>
          </div>
          {children}
        </div>
      </DialogContent>
    </Dialog>
  );
}
