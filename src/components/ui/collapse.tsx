import { cn } from "cn";
import { type ReactNode, useEffect, useState } from "react";

// Making room (docs/PRODUCT-MODEL.md §5, rows 2 and 10): a block that opens
// and shuts by its rows, `grid-template-rows` 0fr to 1fr, so the things
// around it glide rather than jump, and it fades as it goes. Rows making
// room (a course added, a task, a watch, a message, a reaction row) take
// `--dur-base`; an accordion's body takes `--dur-slow`, beside its chevron
// turning. Shut, it's inert, and once it has shut its content goes, so a
// closed body is never in the page (nothing in it is found, focused or read
// out). Reduce Motion shows and hides it at once (styles.css).

const SPEED = {
  base: "duration-(--dur-base)",
  slow: "duration-(--dur-slow)",
} as const;

// Longer than `--dur-slow`, so the close has played before its content goes,
// and short enough that a closed body never lingers (Reduce Motion fires no
// transitionend).
const LET_GO_MS = 320;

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
  // Kept while it shuts, so the close has something to fold away.
  const [held, setHeld] = useState(open);
  if (open && !held) setHeld(true);
  useEffect(() => {
    if (open || !held) return;
    const t = setTimeout(() => setHeld(false), LET_GO_MS);
    return () => clearTimeout(t);
  }, [open, held]);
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
      <div className={cn("min-h-0 overflow-hidden", className)}>
        {open || held ? children : null}
      </div>
    </div>
  );
}

/**
 * False on a list's first draw with its data, true after: a row given it
 * (`ListRow`'s `arrive`, `Collapse`'s `appear`) plays only when it's added
 * later, never when the page loads. `ready` is false while the list's data
 * is still loading, so the rows that loading brings stay still too.
 */
export function useSettled(ready = true): boolean {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (ready) setSettled(true);
  }, [ready]);
  return settled;
}
