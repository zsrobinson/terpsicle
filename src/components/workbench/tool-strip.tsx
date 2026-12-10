import { cn } from "cn";
import { Ellipsis, type LucideIcon } from "lucide-react";
import { type ReactElement, type ReactNode, useEffect, useRef } from "react";
import { SlidingPill } from "~/ui/sliding-pill";
import { WithTooltip } from "~/ui/tooltip";

// The tool strip (CONTEXT.md, "Tool strip"; docs/PRODUCT-MODEL.md §2.3):
// the workbench drawer's header on a phone, which is the rail turned
// sideways. Each tool is its icon; the one you're on is a pill with its
// name, the same `SlidingPill` as the tab bar under it, so the two rows read
// as one control at two depths. It's 48px, one row; a drill-in's Back and
// the object's name take its place (the product leaves it out then).
//
// Its tools fit 390px. Where they don't (large text, a 320px phone) the
// strip scrolls sideways inside its row rather than cut a name short, with
// the current tool kept in view.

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
  return (
    <nav
      aria-label={label}
      data-tool-strip=""
      // `justify-between` falls back to the start once the tools overflow,
      // where `around` would push the first one out of reach.
      className="flex h-12 shrink-0 items-center justify-between gap-0.5 overflow-x-auto border-hairline border-b px-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {children}
    </nav>
  );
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
        {badge}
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
