import { cn } from "cn";
import type { LucideIcon } from "lucide-react";
import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { SlidingPill } from "~/ui/sliding-pill";
import { WithTooltip } from "~/ui/tooltip";

// The tool strip (CONTEXT.md, "Tool strip"; docs/PRODUCT-MODEL.md §2.3):
// the workbench drawer's header on a phone, which is the rail turned
// sideways. Each tool is its icon; the one you're on is a pill with its
// name, the same `SlidingPill` as the tab bar under it, so the two rows read
// as one control at two depths. It's 48px, one row; a drill-in's Back and
// the object's name take its place (the product leaves it out then). It may
// end in a control for the view behind the drawer (Schedule's Day and Week).
//
// Where its tools and the current one's name don't fit, the strip never
// scrolls sideways (review r7). First the current tool is its name alone,
// without its icon: on a phone nothing else names it. Then (a 320px phone,
// large text) every tool is its icon, its pill still marking the current one
// and its name in its tooltip and for a screen reader.

export function ToolStrip({
  label,
  end,
  children,
}: {
  /** The navigation's name for a screen reader ("Tools"). */
  label: string;
  /** A control beside the tools, at the row's end: not one of them. */
  end?: ReactNode;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const fit = useFit(ref);
  const tools = (
    <nav
      ref={ref}
      aria-label={label}
      data-tool-strip=""
      data-fit={fit}
      // `justify-between` falls back to the start if the tools still
      // overflow (very large text), where `around` would push the first
      // one out of reach.
      className={cn(
        "flex h-full min-w-0 flex-1 items-center justify-between overflow-x-auto pl-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        !end && "pr-2",
        // Two tools (Plan's) sit together, not at opposite edges.
        "has-[>:nth-child(2):last-child]:justify-start has-[>:nth-child(2):last-child]:gap-2",
        // The current tool's name stays closed, as the others' are.
        "data-[fit=icons]:[&_[data-tab-label]]:ml-0! data-[fit=icons]:[&_[data-tab-label]]:max-w-0! data-[fit=icons]:[&_[data-tab-label]]:opacity-0!",
        // The current tool's icon gives its room to its name.
        "data-[fit=name]:[&_[aria-pressed=true]_[data-tab-icon]]:hidden data-[fit=name]:[&_[aria-pressed=true]_[data-tab-label]]:ml-0!",
      )}
    >
      {children}
    </nav>
  );
  return (
    <div className="flex h-12 shrink-0 items-center border-hairline border-b">
      {tools}
      {end ? <div className="shrink-0 pr-3 pl-1">{end}</div> : null}
    </div>
  );
}

/** The room a current tool's name takes beside its icon (`ml-1.5`). */
const NAME_GAP = 6;
/** A tool's icon. */
const ICON = 20;

/** What the current tool shows: its icon and name, its name, or its icon. */
type Fit = "whole" | "name" | "icons";

/**
 * How much of the current tool the strip has room for beside the others.
 * Measured against the widest name any of them shows when current, not the
 * current one's, so choosing a tool never flips it and nothing moves under
 * the finger (docs/RULES.md).
 */
function useFit(ref: RefObject<HTMLElement | null>): Fit {
  const [fit, setFit] = useState<Fit>("whole");
  const measure = useCallback(() => {
    const strip = ref.current;
    if (!strip) return;
    const style = getComputedStyle(strip);
    let need =
      Number.parseFloat(style.paddingLeft) +
      Number.parseFloat(style.paddingRight);
    let widest = 0;
    for (const item of strip.children) {
      const name = item.querySelector<HTMLElement>("[data-tab-label]");
      const pill = item.querySelector<HTMLElement>("[data-tab-pill]");
      // Its whole name, open or closed (it clips what's closed).
      if (name) widest = Math.max(widest, name.scrollWidth);
      // The item at rest, from its parts: its own width is mid-change as a
      // name opens, and follows the fit this decides.
      const around = pill && getComputedStyle(pill);
      need += Math.max(
        Number.parseFloat(getComputedStyle(item).minWidth) || 0,
        around
          ? Number.parseFloat(around.paddingLeft) +
              Number.parseFloat(around.paddingRight) +
              ICON
          : 0,
      );
    }
    if (widest > 0) need += widest + NAME_GAP;
    const room = strip.clientWidth + 0.5;
    setFit(
      need <= room
        ? "whole"
        : need - ICON - NAME_GAP <= room
          ? "name"
          : "icons",
    );
  }, [ref]);
  // After every render (a name can change), and on resize.
  useLayoutEffect(() => measure());
  useEffect(() => {
    const strip = ref.current;
    if (!strip || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(strip);
    return () => observer.disconnect();
  }, [measure, ref]);
  return fit;
}

/** Keeps the current tool in view when the strip scrolls sideways. */
function useInView(current: boolean) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const tool = ref.current;
    const strip = tool?.parentElement;
    if (!current || !tool || !strip || strip.scrollWidth <= strip.clientWidth)
      return;
    const start = tool.offsetLeft - strip.offsetLeft;
    if (start < strip.scrollLeft) strip.scrollLeft = start;
    else if (start + tool.offsetWidth > strip.scrollLeft + strip.clientWidth)
      strip.scrollLeft = start + tool.offsetWidth - strip.clientWidth;
  }, [current]);
  return ref;
}

const ITEM =
  "group relative flex min-h-11 min-w-11 shrink-0 select-none items-center justify-center rounded-full outline-offset-[-2px] [-webkit-tap-highlight-color:transparent]";

export function ToolStripItem({
  icon: Icon,
  label,
  shortcut,
  current,
  controls,
  onClick,
  onPreload,
  badge,
}: {
  icon: LucideIcon;
  label: string;
  shortcut?: string;
  /** The tool on screen. */
  current: boolean;
  /** The panel's id, while this tool is in it. */
  controls?: string;
  onClick: () => void;
  /** A touch fires pointerdown well before the tap's click: load the tool's code then. */
  onPreload?: () => void;
  /** A count (Problems'), as on the rail: decoration, the name says it. */
  badge?: ReactNode;
}) {
  const ref = useInView(current);
  return (
    <WithTooltip label={label} shortcut={shortcut} side="top">
      <button
        ref={ref}
        type="button"
        aria-pressed={current}
        aria-controls={current ? controls : undefined}
        onClick={onClick}
        onPointerDown={onPreload}
        onFocus={onPreload}
        className={cn(ITEM, current ? "text-fg" : "text-muted")}
      >
        <SlidingPill
          current={current}
          rest=""
          icon={
            // The count grows to the left, so it never reaches the name.
            <span className="relative flex [&_[data-count-badge]]:-right-1 [&_[data-count-badge]]:left-auto">
              <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
              {badge}
            </span>
          }
          label={label}
        />
      </button>
    </WithTooltip>
  );
}
