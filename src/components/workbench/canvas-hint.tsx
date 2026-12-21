import { cn } from "cn";
import {
  type FocusEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { RADIUS } from "~/ui/radius";
import { useToastUp } from "~/ui/toast";

// What the canvas is saying right now (Schedule's "Showing every section of
// CMSC351…"), as a small card floating over the foot of the canvas: never
// a second bar under the top bar (docs/decisions.md, "One bar at the top").
// It holds no room and moves nothing as it comes or goes; the calendar can
// scroll its last hours clear of it (`data-canvas-hint`). The card is
// as wide as what it says (review round 14: Search's 703px card held 220px
// of words), centred in the room a hint may take (`data-canvas-room`, at
// most 44rem), and that room, not the card, is what a hint's container
// queries (`@xl:` and up) and its words (`HintWords`) measure: a box can't
// take its width from its content and be a size container too, so the
// card's content is never one. It isn't a control, so it's a card's
// corner, not a pill (docs/RULES.md). It's one line at every
// width: a hint says its words whole where they fit and a shorter form
// where they don't (`HintWords`); two lines at 768px and on a phone read
// as a banner (review rounds 11 and 12). While a toast is up the hint isn't:
// one thing speaks at a time, and a toast says what you just did. A hint in
// use is the exception (`useInHand`): its own color dot raises a toast.

/**
 * Whether the hint is being used: focus is on its button or in what that
 * opened (React's focus events come up through a popover's portal). Hidden
 * under the hand, the popover that closes would give its focus back to
 * nothing. Once a toast is up it stays as it was until that has gone, so
 * the hint doesn't blink out as you tab from it to Undo.
 */
function useInHand(toastUp: boolean) {
  const [held, setHeld] = useState(false);
  const focused = useRef(false);
  useEffect(() => {
    if (!toastUp) setHeld(focused.current);
  }, [toastUp]);
  return {
    held,
    onFocus: () => {
      focused.current = true;
      setHeld(true);
    },
    onBlur: (event: FocusEvent<HTMLElement>) => {
      if (event.currentTarget.contains(event.relatedTarget)) return;
      focused.current = false;
      if (!toastUp) setHeld(false);
    },
  };
}

export function CanvasHint({
  children,
  className,
}: {
  /** A one-line hint: its words in `HintWords`, and at most a small button. */
  children: ReactNode;
  className?: string;
}) {
  const toastUp = useToastUp();
  const { held, onFocus, onBlur } = useInHand(toastUp);
  const waits = toastUp && !held;
  return (
    <div
      data-canvas-room=""
      className="@container/canvas flex w-[min(100%,44rem)] min-w-0 justify-center"
    >
      {/* biome-ignore lint/a11y/noStaticElementInteractions: it only watches its own button's focus come and go */}
      <div
        data-canvas-hint=""
        // styles.css puts the toast above a hint that stays.
        data-held={toastUp && held ? "" : undefined}
        onFocus={onFocus}
        onBlur={onBlur}
        style={{ visibility: waits ? "hidden" : undefined }}
        className={cn(
          // One line is 34px whatever it holds, words alone or words and a
          // small button: the room the calendar holds for it from its first
          // paint (review r9: a hint with a button was 38px and moved the
          // grid 4px down as it came).
          "pointer-events-auto flex min-h-8.5 w-fit min-w-0 max-w-full items-center border border-hairline bg-popover px-3 py-1 text-xs shadow-pop max-md:px-2.5",
          RADIUS.container,
          // Gone at once as a toast comes, and back once the toast has left.
          "transition-[visibility] duration-0",
          !waits && "delay-(--dur-quick)",
          className,
        )}
      >
        {/* Its hint's own `@container`, if it has one, is turned off: the
            room above is the container its queries read. */}
        <div className="flex min-w-0 flex-1 items-center *:[container-type:normal]">
          {children}
        </div>
      </div>
    </div>
  );
}

/**
 * A hint's words on one line: `words` where they fit whole, else `short`,
 * else `shortest`, never words cut to "…" while a shorter form would fit
 * (docs/RULES.md; review round 13: "Every section of CMSC351 · click
 * one …" at 320px). Measured, since what fits turns on the words (a
 * course's code, a plan's name) as much as on the width: each form is laid
 * out unseen at its own width, and the first that fits the row's room is
 * the one shown, decided before the first paint, so no other form flashes
 * and nothing waits to appear (no fade: owner, review round 13). Its room
 * is its own box and what its card could still grow by (`CanvasHint`, as
 * wide as what it says), so the room it measures doesn't change with what
 * it shows.
 */
export function HintWords({
  words,
  short,
  shortest,
  id,
  className,
}: {
  words: ReactNode;
  /** The same advice in fewer words, for a narrow calendar (768px, a phone). */
  short: ReactNode;
  /** Fewer still, for the narrowest phone (320px). */
  shortest?: ReactNode;
  id?: string;
  className?: string;
}) {
  const box = useRef<HTMLSpanElement>(null);
  const forms =
    shortest === undefined ? [words, short] : [words, short, shortest];
  const [pick, setPick] = useState(0);
  // The other forms are laid out only once the whole words don't fit, so a
  // hint that fits has its words once on the page.
  const [probing, setProbing] = useState(false);
  // Read by the observer's measure, set up once.
  const probed = useRef(false);
  probed.current = probing;
  const count = useRef(forms.length);
  count.current = forms.length;
  const measure = () => {
    const el = box.current;
    if (!el) return;
    // Its own width, and what the card could still grow by in its room:
    // the card is as wide as what it shows, so the room a longer form
    // would have is more than the shorter one's box.
    const own = el.getBoundingClientRect().width;
    // Not in a test's DOM, which lays nothing out: the words stay whole.
    if (own <= 0) return;
    const card = el.closest("[data-canvas-hint]");
    const space = card?.parentElement?.closest("[data-canvas-room]");
    const room =
      own +
      (card && space
        ? Math.max(
            0,
            space.getBoundingClientRect().width -
              card.getBoundingClientRect().width,
          )
        : 0);
    const width = (i: number) => {
      const form = el.querySelector(`[data-hint-form="${i}"]`);
      if (!form) return Number.POSITIVE_INFINITY;
      const range = document.createRange();
      range.selectNodeContents(form);
      // The words' own width, which a fraction of a pixel past the box
      // shows where the box's whole-pixel width doesn't.
      return range.getBoundingClientRect().width;
    };
    if (!probed.current) {
      if (width(0) > room + 0.01) setProbing(true);
      return;
    }
    const sizes = Array.from({ length: count.current }, (_, i) => width(i));
    const fits = sizes.findIndex((w) => w <= room + 0.01);
    setPick(fits === -1 ? sizes.length - 1 : fits);
  };
  // Every render: the words may have changed (another course's code).
  useLayoutEffect(measure);
  // biome-ignore lint/correctness/useExhaustiveDependencies: set up once
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    // The room the card sits in: a wider window gives a shortened hint
    // room for its whole words, though its own box hasn't changed.
    const space = el.closest("[data-canvas-room]");
    if (space) observer.observe(space);
    // A web font that swaps in changes the words' width, not the box's.
    void document.fonts?.ready.then(measure);
    return () => observer.disconnect();
  }, []);
  const shown = Math.min(pick, forms.length - 1);
  return (
    <span
      ref={box}
      id={id}
      data-hint-words={["full", "short", "shortest"][shown]}
      className={cn("relative min-w-0 flex-1 overflow-x-clip", className)}
    >
      {/* The other forms at their own widths, unseen and clipped to the box, for
          measuring: the shown one's words measure where they're drawn. */}
      {forms.map((form, i) =>
        !probing && i > 0 ? null : i === shown ? (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: the forms are fixed, in order
            key={i}
            data-hint-form={i}
            className="block truncate"
          >
            {form}
          </span>
        ) : (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: the forms are fixed, in order
            key={i}
            aria-hidden="true"
            data-hint-form={i}
            className="invisible absolute top-0 left-0 w-max whitespace-nowrap"
          >
            {form}
          </span>
        ),
      )}
    </span>
  );
}
