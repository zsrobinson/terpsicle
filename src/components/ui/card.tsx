import { cn } from "cn";
import type { ComponentProps } from "react";

// Rhea's card (docs/DESIGN.md §7.3): 24px corners, a faint ring and a
// small shadow. One standalone
// object you press, or one that floats. A generated plan's result, the
// review form. A group of things on a page is a
// `PageSection`, and rows are `ListRow`s: neither gets a box.

/** The card's surface alone, for a card-shaped thing with its own layout. */
export const CARD_SURFACE =
  "rounded-[min(var(--radius-4xl),24px)] bg-raised shadow-sm ring-1 ring-fg/5 dark:ring-fg/10";

export function Card({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="card"
      className={cn("flex flex-col gap-2 p-4", CARD_SURFACE, className)}
      {...props}
    />
  );
}
