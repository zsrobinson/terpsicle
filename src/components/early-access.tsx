import { cn } from "cn";
import type { WithTooltip } from "~/ui/tooltip";

// "Early access" (the owner, 2026-09-28): Terpsicle is still changing. The
// menus' About group says it in words, and the marketing page as a chip.

export const EARLY_ACCESS = "Early access";
export const EARLY_ACCESS_NOTE =
  "Terpsicle's still in active development, so things may change.";

/**
 * The chip. Not a control: the tooltip is for a pointer, and a screen reader
 * reads the note with the words. `Tooltip` is the kit's `WithTooltip`, or
 * the marketing page's stand-in that loads it on first use (so `/` doesn't
 * carry it up front).
 */
export function EarlyAccessChip({
  className,
  Tooltip,
}: {
  className?: string;
  Tooltip: typeof WithTooltip;
}) {
  return (
    <Tooltip label={EARLY_ACCESS_NOTE} side="bottom">
      <span
        data-testid="early-access"
        className={cn(
          "inline-flex h-5 shrink-0 items-center whitespace-nowrap rounded-md border border-hairline-strong px-1.5 text-2xs text-muted",
          className,
        )}
      >
        {EARLY_ACCESS}
        <span className="sr-only">: {EARLY_ACCESS_NOTE}</span>
      </span>
    </Tooltip>
  );
}
