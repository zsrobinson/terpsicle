import { cn } from "cn";
import type { ComponentProps } from "react";

// One standalone object you press or act on: a generated schedule's result,
// the review form. Paper on the sheet with a hairline, never a shadow. A
// group of things on a page is a `PageSection` and rows are `ListRow`s:
// neither gets a box.

/** The card's surface alone, for a card-shaped thing with its own layout. */
export const CARD_SURFACE = "rounded-xl bg-bg ring-1 ring-hairline";

/** A card holding 8px rows with 4px of padding (a semester's list on Plan's board). */
export const DENSE_CARD_SURFACE = CARD_SURFACE;

export function Card({
  className,
  size = "default",
  ...props
}: ComponentProps<"div"> & {
  /**
   * 16px of padding and gaps; 12px small; `lg`, a card that is the page
   * (signing in, your account), 24px, 32px from a tablet up.
   */
  size?: "default" | "sm" | "lg";
}) {
  return (
    <div
      data-slot="card"
      data-size={size}
      className={cn(
        "flex flex-col gap-(--card-spacing) p-(--card-spacing) [--card-spacing:--spacing(4)] data-[size=sm]:[--card-spacing:--spacing(3)] data-[size=lg]:[--card-spacing:--spacing(6)] md:data-[size=lg]:[--card-spacing:--spacing(8)]",
        CARD_SURFACE,
        className,
      )}
      {...props}
    />
  );
}
