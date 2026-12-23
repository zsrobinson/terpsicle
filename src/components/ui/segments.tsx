import { cn } from "cn";
import type { ReactElement } from "react";
import { WithTooltip } from "./tooltip";

// How a segmented control looks (./segmented-control), in a module of its own:
// a menu's Theme row and the link form (./view-switch) draw the same track and
// segments without Base UI's radio group, which every page would load with
// the account menu.

/**
 * The track: 32px on a desktop, 40px on phones, where each segment's hit
 * area is 44px. Equal columns, so the current one's weight moves nothing.
 * Its padding is `--segments-pad`, so a segment's corner is the track's
 * less it, whatever height a caller gives the track.
 */
export const SEGMENTS =
  "inline-grid h-10 w-fit max-w-full shrink-0 auto-cols-fr grid-flow-col items-center rounded-lg bg-hover-weak p-(--segments-pad) text-muted [--segments-pad:calc(var(--spacing)*0.5)] md:h-8";

/**
 * One segment. The current one is `aria-current` (a view) or
 * `aria-checked` (a choice); both draw the same.
 */
const SEGMENT_BASE = cn(
  // `relative` holds an iPhone's haptic overlay (./haptic).
  "relative inline-flex h-full min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-[calc(var(--radius-lg)-var(--segments-pad,0px))] border border-transparent px-3 py-0.5 font-normal text-muted text-sm outline-hidden transition-[color,background-color,box-shadow,border-color] finger:hit [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  "hover:text-fg focus-ring",
  "aria-[current=page]:bg-bg aria-[current=page]:font-medium aria-[current=page]:text-fg aria-[current=page]:not-focus-visible:ring-1 aria-[current=page]:not-focus-visible:ring-hairline dark:aria-[current=page]:bg-[color-mix(in_oklab,var(--hover),var(--fg)_12%)] dark:aria-[current=page]:not-focus-visible:ring-transparent",
  "aria-checked:bg-bg aria-checked:font-medium aria-checked:text-fg aria-checked:not-focus-visible:ring-1 aria-checked:not-focus-visible:ring-hairline dark:aria-checked:bg-[color-mix(in_oklab,var(--hover),var(--fg)_12%)] dark:aria-checked:not-focus-visible:ring-transparent",
  // The chosen one's hairline gives way to the focus ring, the same property.
  // Neighbors paint over an outline drawn outside the box.
  "focus-visible:z-10",
);

/** The hover: a step off the track toward ink, less than the current one's. */
export const SEGMENT_HOVER =
  "bg-[color-mix(in_oklab,var(--hover),var(--fg)_6%)] dark:bg-[color-mix(in_oklab,var(--hover),var(--fg)_4%)]";

/** A segment that draws its own hover: a menu's Theme row. */
export const SEGMENT = cn(
  SEGMENT_BASE,
  "hover:not-aria-checked:not-aria-[current=page]:bg-[color-mix(in_oklab,var(--hover),var(--fg)_6%)] dark:hover:not-aria-checked:not-aria-[current=page]:bg-[color-mix(in_oklab,var(--hover),var(--fg)_4%)]",
);

/** A segment of a track whose one gliding fill is the hover. */
export const GLIDING_SEGMENT = SEGMENT_BASE;

/** A segment's tooltip, when it has one; its label is always visible. */
export function Hinted({
  hint,
  shortcut,
  children,
}: {
  hint: string | undefined;
  shortcut?: string;
  children: ReactElement;
}) {
  return hint ? (
    <WithTooltip label={hint} shortcut={shortcut}>
      {children}
    </WithTooltip>
  ) : (
    children
  );
}
