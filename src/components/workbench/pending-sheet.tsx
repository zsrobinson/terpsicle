import { cn } from "cn";
import { RADIUS } from "~/ui/radius";

/**
 * A desktop page's sheet before the page (./layout's `SHEET`): empty, and
 * where it will be, so nothing moves as the page takes its place. 8px in
 * from the window's edge, or past a workbench's rail (`rail`, Schedule's;
 * Plan's own is `PlanPending`, ./semesters-skeleton).
 */
export function PendingSheet({ rail = false }: { rail?: boolean }) {
  return (
    <div aria-hidden="true" className="flex min-h-0 flex-1 max-md:hidden">
      {/* The rail's own width. */}
      {rail ? <div className="w-14 shrink-0" /> : null}
      <div
        data-sheet=""
        className={cn(
          "mr-2 mb-2 flex-1 border border-hairline bg-bg",
          RADIUS.container,
          !rail && "ml-2",
        )}
      />
    </div>
  );
}
