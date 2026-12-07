import { cn } from "cn";
import type * as React from "react";

function Kbd({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        "pointer-events-none inline-flex h-4 min-w-4 select-none items-center justify-center rounded-sm bg-hover px-1 font-mono text-xs text-muted",
        // Inside the tooltip chip: inverted in light, and on its raised
        // surface in dark (./tooltip.tsx).
        "[[data-chip]_&]:bg-bg/20 [[data-chip]_&]:text-bg",
        "dark:[[data-chip]_&]:bg-hover dark:[[data-chip]_&]:text-muted",
        className,
      )}
      {...props}
    />
  );
}

export { Kbd };
