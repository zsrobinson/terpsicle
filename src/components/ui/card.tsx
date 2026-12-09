import { cn } from "cn";
import type { ComponentProps } from "react";

// Rhea's card (reference/shadcn-rhea, card): 20px of card spacing around
// and between its parts (`--card-spacing`, 16px small), 24px corners
// (`min(radius-4xl, 24px)`), a faint ring and a small shadow. One
// standalone object you press, or one that floats: a generated plan's
// result, the review form. A group of things on a page is a `PageSection`,
// and rows are `ListRow`s: neither gets a box.

/**
 * The card's surface alone, for a card-shaped thing with its own layout and
 * Rhea's card spacing around it (docs/RULES.md, R3: 24px corners only
 * around 20px of padding).
 */
export const CARD_SURFACE =
  "rounded-[min(var(--radius-4xl),24px)] bg-raised shadow-sm ring-1 ring-fg/5 dark:ring-fg/10";

/**
 * The surface of a dense card: 12px of padding or less around rows (a
 * semester's list on Plan's board, a strip of facts). 18px corners, so the
 * card's corner stays concentric with what's inside it (R3).
 */
export const DENSE_CARD_SURFACE =
  "rounded-2xl bg-raised shadow-sm ring-1 ring-fg/5 dark:ring-fg/10";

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
