import { cn } from "cn";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { RADIUS } from "~/ui/radius";

// A rail button's look, apart from what it does (./rail's `RailButton`):
// the box, its icon and label, and the count on the icon's corner. The
// landing's picture of the scheduler draws its rail with these too, so the
// two can't drift apart (review round 14), and they load nothing the
// landing mustn't (no tooltip; scripts/check-bundle.ts).

/**
 * The button's box: 55px in the rail's 61 inside its rule, 3px each side,
 * on whole pixels (review round 10: 54px put it at x = 3.5). Selected is
 * navigation's one current look, the hover's surface and medium weight,
 * no edge bar (docs/RULES.md, C3; the owner, review round 13), and the
 * one tab in ink: the rest stay muted, hovered or not, so hover is the
 * rail's gliding fill alone. A hovered tab took ink too, and at the
 * rail's 11px words the 400/500 weights were all that told a hovered
 * tab from the open one: two looked open (review round 19).
 */
export function railButtonClass({
  selected,
  current,
}: {
  /** Its view shows. */
  selected: boolean;
  /** Its view is the one on screen, or will be once the sidebar opens. */
  current: boolean;
}): string {
  return cn(
    "relative flex w-[55px] flex-col items-center gap-1 py-2 transition-colors",
    RADIUS.row,
    selected ? "bg-hover-weak text-fg" : "text-muted",
    current && !selected && "text-fg",
  );
}

/** What's inside the button: the icon, the label under it, and a count. */
export function RailFace({
  icon: Icon,
  label,
  selected,
  badge,
}: {
  icon: LucideIcon;
  label: string;
  selected: boolean;
  /** A count (`CountBadge`), on the icon's top right corner. */
  badge?: ReactNode;
}) {
  return (
    <>
      {/* The open tab's icon is drawn a step heavier, as its words go
          medium: in its fixed box, so nothing moves. */}
      <Icon size={17} strokeWidth={selected ? 2 : 1.75} aria-hidden="true" />
      {/* Medium when selected, regular otherwise (RULES C3). */}
      <span
        className={cn("text-2xs", selected ? "font-medium" : "font-normal")}
      >
        {label}
      </span>
      {badge ? (
        // The count's frame runs 6px past the button's right edge, so the
        // count (`CountBadge`: 6px in from its frame's right) ends at the
        // button's edge, on the icon's top right corner, clear of its
        // drawing: at the button's own corner, "18" covered a third of the
        // Problems icon (review round 14).
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 -right-1.5"
        >
          {badge}
        </span>
      ) : null}
    </>
  );
}

/**
 * A count on a rail or drawer tab (errors and warnings on Problems): red
 * only for errors. The bar says it in words; here it's a glance.
 */
const COUNT_TONE = {
  error: "bg-error text-bg",
  warn: "bg-warn text-bg",
  accent: "bg-accent text-accent-fg",
} as const;

export function CountBadge({
  count,
  tone,
  className,
}: {
  count: number | string;
  /** The problem tones, or `accent` for a count that isn't a warning (the bell's unread). */
  tone: "error" | "warn" | "accent";
  className?: string;
}) {
  if (count === 0) return null;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "tnum absolute top-1 right-1.5 min-w-[15px] rounded-2xl px-1 text-center font-mono text-2xs leading-[15px]",
        COUNT_TONE[tone],
        className,
      )}
    >
      {count}
    </span>
  );
}
