import { cn } from "cn";
import type { WithTooltip } from "~/ui/tooltip";

// "Beta" (the owner, 2026-12-21; "Early access" from 2026-09-28 until then):
// Terpsicle is still changing. The menus' About group says it in words, and
// the marketing page as a chip.

export const BETA = "Beta";
export const BETA_NOTE =
  "Terpsicle's still in active development, so things may change.";

/**
 * The chip. Not a control: the tooltip is for a pointer, and a screen reader
 * reads the note with the words. `Tooltip` is the kit's `WithTooltip`, or
 * the marketing page's stand-in that loads it on first use (so `/` doesn't
 * carry it up front).
 */
export function BetaChip({
  className,
  Tooltip,
}: {
  className?: string;
  Tooltip: typeof WithTooltip;
}) {
  return (
    <Tooltip label={BETA_NOTE} side="bottom">
      <span
        data-testid="beta"
        className={cn(
          "inline-flex h-5 shrink-0 items-center whitespace-nowrap rounded-md border border-hairline-strong px-1.5 text-muted text-xs",
          className,
        )}
      >
        {BETA}
        <span className="sr-only">: {BETA_NOTE}</span>
      </span>
    </Tooltip>
  );
}
