import { cn } from "cn";
import { RADIUS } from "~/ui/radius";

/**
 * A desktop page's sheet before the page (./layout's `SHEET`): empty, and
 * where it will be, so nothing moves as the page takes its place. 8px in
 * from the window's edge, or past a workbench's rail: Schedule always has
 * one (`rail`), Plan only once this browser has a four-year plan
 * (`rail="planned"`), which its last visit noted on `<html>`
 * (~/lib/boot-hints).
 */
export function PendingSheet({ rail = false }: { rail?: boolean | "planned" }) {
  const planned = rail === "planned";
  return (
    <div aria-hidden="true" className="flex min-h-0 flex-1 max-md:hidden">
      {/* The rail's own width. */}
      {rail ? (
        <div
          className={cn(
            "w-14 shrink-0",
            planned && "hidden [:root[data-boot-four-year]_&]:block",
          )}
        />
      ) : null}
      <div
        data-sheet=""
        className={cn(
          "mr-2 mb-2 flex-1 border border-hairline bg-bg",
          RADIUS.container,
          rail !== true && "ml-2",
          planned && "[:root[data-boot-four-year]_&]:ml-0",
        )}
      />
    </div>
  );
}
