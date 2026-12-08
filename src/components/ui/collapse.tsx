import { cn } from "cn";
import type { ReactNode } from "react";

// Making room (docs/PRODUCT-MODEL.md §5, rows 2 and 10): a block that opens
// and shuts by its rows, `grid-template-rows` 0fr to 1fr, so the things
// around it glide rather than jump, and it fades as it goes. Rows making
// room (a course added, a task, a watch, a message, a reaction row) take
// `--dur-base`; an accordion's body takes `--dur-slow`, beside its chevron
// turning. Shut, it's inert: nothing in it takes focus or is read out.
// Reduce Motion shows and hides it at once (styles.css).

const SPEED = {
  base: "duration-(--dur-base)",
  slow: "duration-(--dur-slow)",
} as const;

export function Collapse({
  open,
  appear = false,
  speed = "base",
  className,
  children,
}: {
  open: boolean;
  /** Opens from shut when it mounts: a row that has just arrived. */
  appear?: boolean;
  speed?: keyof typeof SPEED;
  /** On the inner block, which holds the content. */
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      data-collapse={open ? "open" : "shut"}
      inert={!open}
      className={cn(
        "grid transition-[grid-template-rows,opacity] ease-out",
        SPEED[speed],
        open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
        appear && open && "starting:grid-rows-[0fr] starting:opacity-0",
      )}
    >
      <div className={cn("min-h-0 overflow-hidden", className)}>{children}</div>
    </div>
  );
}
