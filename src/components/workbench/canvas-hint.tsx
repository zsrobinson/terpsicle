import { cn } from "cn";
import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { RADIUS } from "~/ui/radius";

// What the canvas is saying right now (Schedule's "Showing every section of
// CMSC351…"), as a small card floating over the top of the canvas, just
// under the calendar's day names: never a second bar under the family bar
// (docs/decisions.md, "One bar at the top"). It floats; the calendar keeps
// its room at the top of the grid, so it never covers the first classes,
// and scrolls what it shows clear of it (`data-canvas-hint`). Its width is
// set, not its content's, so a hint's container queries (`@xl:` and up) see
// the room it has. It isn't a control, so it's a card's corner, not a pill
// (docs/RULES.md, R1 and R3). It's one line at every width: a hint says
// its words whole where they fit and a shorter form where they don't
// (`HintWords`); two lines at 768px and on a phone read as a banner
// (review rounds 11 and 12).

export function CanvasHint({
  children,
  className,
}: {
  /** A one-line hint: its words in `HintWords`, and at most a small button. */
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      data-canvas-hint=""
      className={cn(
        // One line is 34px whatever it holds, words alone or words and a
        // small button: the room the calendar holds for it from its first
        // paint (review r9: a hint with a button was 38px and moved the
        // grid 4px down as it came).
        "@container/canvas pointer-events-auto flex min-h-8.5 w-[min(100%,44rem)] items-center border border-keyline bg-raised px-3 py-1 text-xs shadow-pop max-md:px-2.5",
        RADIUS.container,
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 items-center">{children}</div>
    </div>
  );
}

/**
 * A hint's words on one line: `words` where they fit whole, else `short`,
 * never words cut to "…" while a shorter form would fit (docs/RULES.md,
 * L9). Measured, since what fits turns on the words (a course's code, a
 * plan's name) as much as on the width; it's decided before the first
 * paint, so the long form never flashes. Takes the row's free room
 * (`flex-1`), so the room it measures doesn't change with what it shows.
 */
export function HintWords({
  words,
  short,
  id,
  className,
}: {
  words: ReactNode;
  /** The same advice in fewer words, for a narrow calendar (768px, a phone). */
  short: ReactNode;
  id?: string;
  className?: string;
}) {
  const full = useRef<HTMLSpanElement>(null);
  const [tight, setTight] = useState(false);
  const measure = () => {
    const el = full.current;
    if (!el) return;
    const range = document.createRange();
    // Not in a test's DOM, which lays nothing out: the words stay whole.
    if (typeof range.getBoundingClientRect !== "function") return;
    range.selectNodeContents(el);
    // The words' own width, which a fraction of a pixel past the box shows
    // where the box's whole-pixel scrollWidth doesn't.
    setTight(
      range.getBoundingClientRect().width >
        el.getBoundingClientRect().width + 0.01,
    );
  };
  // Every render: the words may have changed (another course's code).
  useLayoutEffect(measure);
  // biome-ignore lint/correctness/useExhaustiveDependencies: set up once
  useEffect(() => {
    const el = full.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    // A web font that swaps in changes the words' width, not the box's.
    void document.fonts?.ready.then(measure);
    return () => observer.disconnect();
  }, []);
  return (
    <span
      id={id}
      data-hint-words={tight ? "short" : "full"}
      className={cn("relative min-w-0 flex-1", className)}
    >
      <span
        ref={full}
        aria-hidden={tight || undefined}
        className={cn(
          "block truncate",
          tight && "invisible absolute inset-x-0 top-0",
        )}
      >
        {words}
      </span>
      {tight ? <span className="block truncate">{short}</span> : null}
    </span>
  );
}
