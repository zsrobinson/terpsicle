import { cn } from "cn";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { TONE_FILL } from "~/lib/emphasis";
import { RADIUS } from "~/ui/radius";

// A rail button's look, apart from what it does (./rail's `RailButton`):
// the box, its icon and label, and the count on the icon's corner. The
// landing's picture of the scheduler draws its rail with these too, so the
// two can't drift apart (review round 14), and they load nothing the
// landing mustn't (no tooltip; scripts/check-bundle.ts).

/**
 * The button's box: 48px square in the rail's 56. Selected is navigation's
 * one current look, the hover's fill, ink and medium words. The rest stay
 * muted, hovered or not, so a hovered tool never reads as a second open one.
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
    "relative flex size-12 shrink-0 flex-col items-center justify-center gap-0.5 transition-colors",
    RADIUS.control,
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
      <span className="relative flex">
        <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
        {badge}
      </span>
      <span className={cn("text-2xs", selected && "font-medium")}>{label}</span>
    </>
  );
}

const COUNT_TONE = {
  error: TONE_FILL.error,
  warn: TONE_FILL.warn,
  accent: "bg-accent text-accent-fg",
} as const;

/**
 * A count on an icon's top right corner (problems on the rail and the
 * drawer's strip, unread on the bell): a round 16px counter, drawn inside
 * the icon's own `relative` box, 4px onto it, so two digits don't cover its
 * drawing. The control says it in words; this is a
 * glance.
 */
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
      data-count-badge=""
      className={cn(
        "tnum pointer-events-none absolute -top-1.5 left-4 h-4 min-w-4 px-0.5 text-center font-medium text-2xs leading-4",
        RADIUS.dot,
        COUNT_TONE[tone],
        className,
      )}
    >
      {count}
    </span>
  );
}
