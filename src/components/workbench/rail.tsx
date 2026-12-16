import { cn } from "cn";
import type { LucideIcon } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { WithTooltip } from "~/ui/tooltip";
import { RailFace, railButtonClass } from "./rail-face";

export { CountBadge } from "./rail-face";

// A workbench's labeled rail (SPEC §2; docs/COHESION.md §4): its views, one
// button each, with anything else (Install) at the foot. Clicking the open
// view collapses the sidebar and any view reopens it; each product decides
// what a click does. The open view is the hover's fill with its icon and
// words in ink and medium, the rest muted (./rail-face), no ring or shadow,
// kept light so the rail doesn't read like a chat app (DESIGN §5).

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
        className={railButtonClass({ selected, current })}
      >
        <RailFace icon={Icon} label={label} selected={selected} badge={badge} />
      </button>
    </WithTooltip>
  );
}
