import { cn } from "cn";
import type { LucideIcon } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { WithTooltip } from "~/ui/tooltip";
import { RailFace, railButtonClass } from "./rail-face";

export { CountBadge } from "./rail-face";

// A workbench's rail (docs/RULES.md §2): its tools, one button each, on the
// chrome beside the sheet, with anything else (Install) at the foot, all on
// one centre line. Clicking the open tool hides the sidebar and any tool
// brings it back; each product decides what a click does.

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
    <div
      data-rail=""
      className="flex w-14 shrink-0 flex-col items-center overflow-y-auto pb-2 [scrollbar-width:none]"
    >
      <nav
        aria-label={label}
        className={cn("flex flex-col items-center gap-1", GLIDE_GROUP)}
      >
        <GlideFill />
        {children}
      </nav>
      <div className="mt-auto flex flex-col items-center gap-1 pt-2">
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
        data-current={current ? "" : undefined}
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
