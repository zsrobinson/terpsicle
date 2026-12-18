import { cn } from "cn";
import type { ReactNode } from "react";
import { RADIUS } from "./radius";

// An example of what a page will hold, where one helps (docs/PRODUCT-MODEL.md
// §4.4 rule 11): below an empty state or the signed-out template, in the
// page's flow, under a visible "Example" label. Never behind a card and never
// under one: it takes its own room, so nothing covers it and nothing is
// clipped by it. It's a drawing, not your data: hidden from screen readers,
// its label too (a figure read out as "Example" and nothing more says less
// than none), and out of reach of the pointer and the keyboard. The drawing is the
// product's own (Todo's week), drawn as the real thing is; its frame, one
// hairline at a container's corner, is drawn here, the same for every one.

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
      <div
        className={cn(
          "overflow-hidden border border-hairline",
          RADIUS.container,
        )}
      >
        {children}
      </div>
    </figure>
  );
}
