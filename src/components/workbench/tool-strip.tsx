import { cn } from "cn";
import { Ellipsis, type LucideIcon } from "lucide-react";
import {
  type ReactElement,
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
// the object's name take its place (the product leaves it out then).
//
// Its tools and the current one's name fit 375px. Where they don't (a
// 320px phone, large text) the strip never scrolls sideways (review r7):
// every tool, the current one too, is its icon alone, its pill still
// marking it and its name in its tooltip and for a screen reader.

/** The current tool's pill: the hover surface, as on the rail (docs/RULES.md, C3). */
const TINT = "bg-hover-weak";

export function ToolStrip({
  label,
  children,
}: {
  /** The navigation's name for a screen reader ("Tools"). */
  label: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const compact = useCompact(ref);
  return (
    <nav
      ref={ref}
      aria-label={label}
      data-tool-strip=""
      data-compact={compact ? "" : undefined}
      // `justify-between` falls back to the start if the tools still
      // overflow (very large text), where `around` would push the first
      // one out of reach.
      className={cn(
        "flex h-12 shrink-0 items-center justify-between gap-0.5 overflow-x-auto border-hairline border-b px-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        // Compact: the current tool's name stays closed, as the others' are.
        "data-compact:[&_[data-tab-label]]:ml-0! data-compact:[&_[data-tab-label]]:max-w-0! data-compact:[&_[data-tab-label]]:opacity-0!",
      )}
    >
      {children}
    </nav>
  );
}

/** The room a current tool's name takes beside its icon (`ml-1.5`). */
const NAME_GAP = 6;

/**
 * Whether the strip is too narrow for its tools and the widest name any of
 * them shows when current: then every tool is its icon. Measured against
 * the widest name, not the current one's, so choosing a tool never flips it
 * and nothing moves under the finger (docs/RULES.md, R-A).
 */
function useCompact(ref: RefObject<HTMLElement | null>): boolean {
  const [compact, setCompact] = useState(false);
  const measure = useCallback(() => {
    const strip = ref.current;
    if (!strip) return;
    const style = getComputedStyle(strip);
    let need =
      Number.parseFloat(style.paddingLeft) +
      Number.parseFloat(style.paddingRight) +
      Number.parseFloat(style.columnGap || "0") *
        Math.max(0, strip.children.length - 1);
    let widest = 0;
    for (const item of strip.children) {
      const name = item.querySelector<HTMLElement>("[data-tab-label]");
      // The item at rest: its width less whatever of its name is open.
      let rest = item.getBoundingClientRect().width;
      if (name) {
        rest -=
          name.getBoundingClientRect().width +
          Number.parseFloat(getComputedStyle(name).marginLeft);
        // Its whole name, open or closed (it clips what's closed).
        widest = Math.max(widest, name.scrollWidth);
      }
      need += Math.max(rest, MIN_ITEM);
    }
    if (widest > 0) need += widest + NAME_GAP;
    setCompact(need > strip.clientWidth + 0.5);
  }, [ref]);
  // After every render (a folded tool's name can change), and on resize.
  useLayoutEffect(() => measure());
  useEffect(() => {
    const strip = ref.current;
    if (!strip || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(strip);
    return () => observer.disconnect();
  }, [measure, ref]);
  return compact;
}

/** An item's least width: its 44px target (`min-w-11`). */
const MIN_ITEM = 44;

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
  "group relative flex min-h-11 min-w-11 shrink-0 select-none items-center justify-center rounded-2xl outline-offset-[-2px] [-webkit-tap-highlight-color:transparent]";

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
          tint={TINT}
          rest=""
          icon={<Icon size={20} strokeWidth={1.75} aria-hidden="true" />}
          label={label}
        />
        {badge ? (
          // The count sits on the icon's corner, where the icon alone has
          // it, so a current tool's open name never runs under it.
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-0 h-11 w-[42px]"
          >
            {badge}
          </span>
        ) : null}
      </button>
    </WithTooltip>
  );
}

/**
 * The strip's last item, for tools that don't fit it: a menu of them (and
 * whatever else the product keeps there). While one of them is the tool
 * you're on, this item is its pill, so the current tool always shows by
 * name. `menu` is the kit's `ActionMenu`, given this trigger.
 */
export function ToolStripMore({
  current,
  menu,
}: {
  /** The folded tool on screen, if any. */
  current: { icon: LucideIcon; label: string } | null;
  /** Renders the menu around the trigger it's given. */
  menu: (trigger: ReactElement) => ReactNode;
}) {
  const ref = useInView(current !== null);
  const Icon = current?.icon ?? Ellipsis;
  return menu(
    <button
      ref={ref}
      type="button"
      aria-label={current ? `${current.label}. More tools` : "More tools"}
      className={cn(
        ITEM,
        current ? "text-fg" : "text-muted",
        "data-popup-open:text-fg",
      )}
    >
      <SlidingPill
        current={current !== null}
        tint={TINT}
        rest=""
        icon={<Icon size={20} strokeWidth={1.75} aria-hidden="true" />}
        label={current?.label ?? ""}
      />
    </button>,
  );
}
