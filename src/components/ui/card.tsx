import { cn } from "cn";
import type { ComponentProps } from "react";

// Rhea's card (reference/shadcn-rhea, card): 20px of card spacing around
// and between its parts (`--card-spacing`, 16px small), a faint ring and a
// small shadow, at the app's one card corner, 14px (docs/RULES.md, R3; the
// owner's call over Rhea's 24px). One
// standalone object you press, or one that floats: a generated plan's
// result, the review form. A group of things on a page is a `PageSection`,
// and rows are `ListRow`s: neither gets a box.

/**
 * The card's surface alone, for a card-shaped thing with its own layout.
 */
export const CARD_SURFACE =
  "rounded-xl bg-raised shadow-sm ring-1 ring-fg/5 dark:ring-fg/10";

/**
 * The surface of a card holding rows with 4px of padding (a semester's
 * list on Plan's board): 4 + 10 = 14px, concentric with its rows (R3).
 */
export const DENSE_CARD_SURFACE =
  "rounded-xl bg-raised shadow-sm ring-1 ring-fg/5 dark:ring-fg/10";

export function Card({
  className,
  size = "default",
  ...props
}: ComponentProps<"div"> & {
  /** `sm`: Rhea's small card, 16px of spacing. */
  size?: "default" | "sm";
}) {
  return (
    <div
      data-slot="card"
      data-size={size}
      className={cn(
        "flex flex-col gap-(--card-spacing) p-(--card-spacing) [--card-spacing:--spacing(5)] data-[size=sm]:[--card-spacing:--spacing(4)]",
        CARD_SURFACE,
        className,
      )}
      {...props}
    />
  );
}
