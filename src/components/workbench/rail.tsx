import { cn } from "cn";
import type { LucideIcon } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";

// A workbench's labeled rail (SPEC §2; docs/COHESION.md §4): its views, one
// button each, with anything else (Install) at the foot. Clicking the open
// view collapses the sidebar and any view reopens it; each product decides
// what a click does. The active state is a soft fill and a thin edge bar,
// no ring or shadow, kept light so the rail doesn't read like a chat app
// (DESIGN §5).

export function WorkbenchRail({
  label,
  children,
  footer,
}: {
  /** The navigation's name for a screen reader ("Sidebar tabs"). */
  label: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  // On a short screen (a phone on its side gets this layout) the views run
  // past the bottom: the rail scrolls, with no scrollbar eating its width.
  return (
    <div className="flex w-[62px] shrink-0 flex-col items-center overflow-y-auto border-hairline border-r bg-panel py-2 [scrollbar-width:none]">
      <nav
        aria-label={label}
        // No gaps: items touch, so the pointer never crosses dead space
        // (cursor auto under a fill that still shows an item).
        className={cn("flex flex-col items-center", GLIDE_GROUP)}
      >
        {/* Hover glides from view to view (4B). */}
        <GlideFill />
        {children}
      </nav>
      <div
        // Its 28px buttons 16px in, on a whole pixel: centred in the rail's
        // 61px they sat at x 16.5, with blurred edges (docs/RULES.md, L6;
        // review round 11).
        className="mt-auto flex flex-col gap-1 self-stretch pl-4"
      >
        {footer}
      </div>
    </div>
  );
}

/** A rail button's tooltip: what a click on it will do. */
export function railHint(
  label: string,
  {
    current,
    open,
    drilled,
  }: { current: boolean; open: boolean; drilled: boolean },
): string {
  if (!current || !open) return label;
  if (drilled) return `Back to ${label}`;
  return `${label} (click again to hide the sidebar)`;
}

export function RailButton({
  icon: Icon,
  label,
  hint,
  shortcut,
  current,
  open,
  controls,
  onClick,
  onPreload,
  badge,
}: {
  icon: LucideIcon;
  label: string;
  /** The tooltip (`railHint`). */
  hint: string;
  shortcut?: string;
  /** The view on screen, or on screen once the sidebar opens. */
  current: boolean;
  /** Whether the sidebar shows. */
  open: boolean;
  /** The sidebar panel's id, while this view is in it. */
  controls: string;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
  /** Loads the view's code on intent, so it's usually there by the click. */
  onPreload?: () => void;
  badge?: ReactNode;
}) {
  const selected = current && open;
  return (
    // Its label shows under its icon, so the tooltip (what a click does, and
    // the key) is for the keyboard: on hover it sat over the panel's title.
    <WithTooltip label={hint} shortcut={shortcut} side="right" hover={false}>
      <button
        type="button"
        aria-pressed={selected}
        aria-controls={selected ? controls : undefined}
        onClick={onClick}
        onPointerEnter={onPreload}
        onFocus={onPreload}
        className={cn(
          // 55px in the rail's 61 inside its rule: 3px each side, on
          // whole pixels (review round 10: 54px put it at x = 3.5).
          "relative flex w-[55px] flex-col items-center gap-1 py-2 transition-colors",
          RADIUS.row,
          // Selected: the hover's surface, medium weight, and a 2px bar at
          // the rail's edge, the indicator that a hovered tab never has
          // (docs/RULES.md, C3). Hover is the rail's gliding fill.
          selected
            ? "bg-hover-weak text-fg before:-left-[3px] before:absolute before:inset-y-3 before:w-0.5 before:rounded-sm before:bg-fg"
            : "text-muted hover:text-fg",
          current && !open && "text-fg",
        )}
      >
        <Icon size={17} strokeWidth={1.75} aria-hidden="true" />
        {/* Medium when selected, regular otherwise (RULES C3). */}
        <span
          className={cn("text-2xs", selected ? "font-medium" : "font-normal")}
        >
          {label}
        </span>
        {badge}
      </button>
    </WithTooltip>
  );
}

/**
 * A count on a rail or drawer tab (errors and warnings on Problems): red
 * only for errors. The bar says it in words; here it's a glance.
 */
export function CountBadge({
  count,
  tone,
  className,
}: {
  count: number;
  tone: "error" | "warn";
  className?: string;
}) {
  if (count === 0) return null;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "tnum absolute top-1 right-1.5 min-w-[15px] rounded-2xl px-1 text-center font-mono text-2xs text-bg leading-[15px]",
        tone === "error" ? "bg-error" : "bg-warn",
        className,
      )}
    >
      {count}
    </span>
  );
}
