import { cn } from "cn";
import {
  type ReactNode,
  type RefObject,
  startTransition,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { DUR_MS, durationToken, easeToken, reducedMotion } from "./motion";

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
const LET_GO_MS = DUR_MS["--dur-slow"] + 40;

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
 * An accordion whose shut state still shows some of it (a paragraph clamped
 * to four lines), so its rows can't fold to nothing: the block goes from the
 * one height to the other on the accordion's own timing. Call what it
 * returns just before `open` changes.
 */
export function useGrow(
  ref: RefObject<HTMLElement | null>,
  open: boolean,
): () => void {
  const before = useRef<number | null>(null);
  const playing = useRef<Animation | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: plays as it opens or shuts
  useLayoutEffect(() => {
    const el = ref.current;
    const from = before.current;
    before.current = null;
    // One pressed again part way: its own height is measured, not the fold's.
    playing.current?.cancel();
    playing.current = null;
    if (!el || from === null || !el.animate || reducedMotion()) return;
    const to = el.offsetHeight;
    if (from === to) return;
    // On the clamped block itself, not a wrapper: taller than its clamp, it
    // still draws the lines past it, so they leave with its edge.
    playing.current = el.animate(
      [
        { height: `${from}px`, overflow: "clip" },
        { height: `${to}px`, overflow: "clip" },
      ],
      {
        duration: durationToken(el, "--dur-slow"),
        easing: easeToken(el, "--ease-out"),
      },
    );
  }, [open]);
  return useCallback(() => {
    before.current = ref.current?.offsetHeight ?? null;
  }, [ref]);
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
    // Nothing on screen waits for it (it's for rows still to come), and it
    // draws the whole list again: never in the way of the page's first paint.
    if (ready) startTransition(() => setSettled(true));
  }, [ready]);
  return settled;
}
