import { cn } from "cn";
import type * as React from "react";

function Kbd({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        "pointer-events-none inline-flex h-5 w-fit min-w-5 select-none items-center justify-center gap-1 rounded-lg border border-hairline bg-hover px-1 font-sans font-medium text-xs text-muted [&_svg:not([class*='size-'])]:size-3",
        // Inside the tooltip chip: inverted in light, and on its raised
        // surface in dark (./tooltip.tsx).
        "[[data-chip]_&]:border-transparent [[data-chip]_&]:bg-bg/20 [[data-chip]_&]:text-bg",
        "dark:[[data-chip]_&]:bg-hover dark:[[data-chip]_&]:text-muted",
        className,
      )}
      {...props}
    />
  );
}

export { Kbd };
