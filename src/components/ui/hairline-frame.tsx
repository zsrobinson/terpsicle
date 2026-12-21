import { cn } from "cn";
import type { ReactNode } from "react";
import { RADIUS } from "./radius";

/**
 * One hairline at a container's corner, around a piece of the app shown on a
 * page about it: `EmptyExample`'s drawing, `/agents`' sample answers. What's
 * inside meets its edges. A group of a page's own things gets no box
 * (`PageSection`), and a thing you press or act on is a `Card`.
 */
export function HairlineFrame({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "overflow-hidden border border-hairline",
        RADIUS.container,
        className,
      )}
    >
      {children}
    </div>
  );
}
