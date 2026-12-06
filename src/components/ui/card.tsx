import { cn } from "cn";
import type { ComponentProps } from "react";

// Rhea's card on paper (docs/DESIGN.md §7.3): rounded, a soft ring and a
// small shadow. One standalone
// object you press, or one that floats. A generated plan's result, the
// review form. A group of things on a page is a
// `PageSection`, and rows are `ListRow`s: neither gets a box.

export function Card({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="card"
      className={cn(
        "flex flex-col gap-2 rounded-2xl bg-raised p-3 shadow-offset ring-1 ring-keyline",
        className,
      )}
      {...props}
    />
  );
}
