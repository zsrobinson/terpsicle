import { Copy } from "lucide-react";
import type { ReactNode } from "react";
import {
  type CourseCode,
  type Section,
  sectionKey,
  type TermId,
} from "~/core/schema";
import { copySectionNumber } from "~/features/courses/copy-section";
import { Button } from "~/ui/button";
import { Sheet, SheetTitle } from "~/ui/sheet";
import { SeatBell } from "./seat-bell";

// On a touch screen, what a tap on a section's row opens: the actions a
// mouse finds on the row's hover, so the row itself keeps one button
// (docs/RULES.md §8). Its own chunk, so the drawer's code loads with the
// first tap, not with course details (scripts/check-bundle.ts).

export function SectionSheet({
  open,
  onOpenChange,
  courseCode,
  section,
  termId,
  bell,
  full,
  action,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  courseCode: CourseCode;
  section: Section;
  termId: TermId;
  /** Whether its seats can be watched. */
  bell: boolean;
  full: boolean;
  /** Adds it, switches to it or takes it out; nothing on a shared schedule. */
  action: ReactNode;
  /** When it meets. */
  children: ReactNode;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <div className="flex flex-col gap-4 px-4 pt-1 pb-6">
        <div>
          <SheetTitle className="emph-title text-base">
            <span className="ident">
              {courseCode} {section.code}
            </span>
          </SheetTitle>
          <div className="mt-0.5 text-sm">{children}</div>
        </div>
        <div className="flex flex-wrap gap-2">
          {action}
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void copySectionNumber(courseCode, section.code);
              onOpenChange(false);
            }}
          >
            <Copy aria-hidden="true" />
            Copy section number
          </Button>
          {bell ? (
            <SeatBell
              termId={termId}
              sectionKey={sectionKey(courseCode, section.code)}
              full={full}
              variant="button"
            />
          ) : null}
        </div>
      </div>
    </Sheet>
  );
}
