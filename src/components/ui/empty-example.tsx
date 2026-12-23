import { cn } from "cn";
import type { ReactNode } from "react";
import { HairlineFrame } from "./hairline-frame";

// An example of what a page will hold (docs/PRODUCT-MODEL.md §4.4 rule 11):
// below an empty state or the signed-out template, in the page's flow, under a
// visible "Example" label. It's a drawing, not your data: hidden from screen
// readers and out of reach of the pointer and the keyboard. The drawing is the
// product's own (Todo's week); its frame (`HairlineFrame`) is the same for
// every one.

export function EmptyExample({
  children,
  className,
}: {
  /**
   * The drawing: made-up content, drawn as the real page draws it. No frame
   * of its own: it meets this one's edges.
   */
  children: ReactNode;
  className?: string;
}) {
  return (
    <figure
      data-slot="empty-example"
      aria-hidden="true"
      inert
      className={cn(
        "pointer-events-none flex select-none flex-col gap-2",
        className,
      )}
    >
      <figcaption className="emph-secondary text-xs">Example</figcaption>
      <HairlineFrame>{children}</HairlineFrame>
    </figure>
  );
}
