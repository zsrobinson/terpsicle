// The look every floating layer shares (menus, context menus, selects,
// popovers), so a row's right-click menu, its ⋯ menu and a select's list are
// one card: Rhea's rounded paper card with a soft ring and shadow, and the
// soft gray highlight (docs/DESIGN.md §7.3).

/**
 * A popup's card: Rhea's popover surface (its own `popover` color, a step
 * off the page, with Rhea's ring and large shadow), 14px: its 4px of padding
 * around 10px items (docs/RULES.md, R3).
 */
export const POPUP_CARD =
  "rounded-xl bg-popover text-fg shadow-lg outline-none ring-1 ring-fg/5 dark:ring-fg/10";

/**
 * A floating layer's way in and out (docs/PRODUCT-MODEL.md §5, row 6): it
 * grows from the point it came out of (Base UI's `--transform-origin`),
 * from 96% with a fade on `--dur-base`, and leaves quicker than it came, on
 * `--dur-quick`. Base UI sets the starting and ending styles, and
 * `data-instant` when a close shouldn't animate (a pick, Esc). Under Reduce
 * Motion it only fades, as iOS does (the `!` beats styles.css's blanket
 * `transition: none`). ActionMenu's desktop menu uses these too, so every
 * menu looks and moves the same.
 */
const LAYER_MOTION =
  "transition-[opacity,scale] duration-(--dur-base) ease-out data-ending-style:duration-(--dur-quick) data-starting-style:opacity-0 data-ending-style:opacity-0 data-instant:transition-none motion-reduce:transition-opacity! motion-reduce:duration-(--dur-quick)! motion-reduce:data-starting-style:scale-100 motion-reduce:data-ending-style:scale-100 motion-reduce:data-instant:transition-none!";

export const POPUP_MOTION = `origin-(--transform-origin) data-starting-style:scale-96 data-ending-style:scale-96 ${LAYER_MOTION}`;

/** A dialog's: from 97%, from its own middle; it has no trigger to grow from. */
export const DIALOG_MOTION = `data-starting-style:scale-97 data-ending-style:scale-97 ${LAYER_MOTION}`;

/**
 * A list popup's height and scroll, menus' and selects' alike: as tall as
 * its rows, up to all the room there is on its side of the trigger (Base
 * UI's `--available-height`), and past that it scrolls with a shade at the
 * cut edge (`scroll-cue`, styles.css). The `!` keeps a caller from capping
 * it at a fixed height that cuts rows off with room to spare (review round
 * 7: Search's Gen-eds menu at 320px of its 448).
 */
export const POPUP_SCROLL =
  "max-h-(--available-height)! overflow-y-auto overflow-x-hidden scroll-cue";

/** A menu's card: Rhea's `min-w-32`. */
export const MENU_POPUP = `${POPUP_CARD} ${POPUP_MOTION} min-w-32 ${POPUP_SCROLL} p-1 relative isolate`;

/**
 * One row of a menu (Rhea's 28px, 44px on phones), at the app's one item
 * corner, 10px (docs/RULES.md, R2). A checked or current one is medium,
 * beside its check (C3).
 * Its highlight is the menu's gliding fill (`GlideFill`); a finger, which
 * the fill skips, gets its own.
 */
export const MENU_ITEM =
  "relative flex min-h-7 max-md:min-h-11 w-full select-none items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm outline-none data-disabled:pointer-events-none pointer-coarse:data-highlighted:bg-hover-weak data-checked:font-medium aria-checked:font-medium aria-[current=page]:font-medium data-disabled:opacity-50 [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_[data-integration]>svg]:mr-1 [&_[data-integration]]:flex [&_[data-integration]]:items-center";

/**
 * A checkable item's room for its check (Rhea's `pr-8`), and the check
 * itself: lucide's Check at 16px, 8px from the right edge. Every checkbox
 * item, radio item and select item draws exactly this (docs/RULES.md, C2).
 */
export const MENU_CHECK_ROOM = "pr-8";
export const MENU_CHECK =
  "pointer-events-none absolute right-2 flex size-4 items-center justify-center";

/**
 * A hairline between groups of items, edge to edge: the one hairline token
 * at full strength, as every other rule in the app (review round 7: at half
 * it was 1.15:1 on a dark menu beside the rest's 1.36:1).
 */
export const MENU_SEPARATOR = "-mx-1 my-1 h-px bg-hairline";

/** Where a positioned layer sits, over the page and its bars. */
export const POPUP_LAYER = "z-50 outline-none";

/**
 * Every positioner's: fixed to the viewport, as Radix placed them, so a
 * popup stays by its trigger inside a scrolling panel and axe measures it as
 * the floating layer it is rather than as page content covering the rows
 * under it; and `data-floating`, which marks a floating layer for e2e's axe
 * scan (outside any landmark on purpose).
 */
export const POSITIONER = {
  positionMethod: "fixed",
  "data-floating": "",
} as const;

/** A positioner's collision padding: one number, or per side. */
type Padding =
  | number
  | Partial<Record<"top" | "right" | "bottom" | "left", number>>;

/**
 * `padding` with its top moved under the family bar: popovers and menus
 * never cover the top bar (the owner, review round 15: the reviews
 * popover started at y 27, over the bar's "/ Plan A"). The bar's bottom
 * edge is where their room starts, read as one opens. A popup that opens
 * from the bar opens under it anyway; on a page without the bar, the top
 * is the window's.
 */
export function underBar(padding: Padding = 8): Padding {
  const sides =
    typeof padding === "number"
      ? { top: padding, right: padding, bottom: padding, left: padding }
      : padding;
  if (typeof document === "undefined") return sides;
  const bar = document.querySelector('[data-slot="app-bar"]');
  const bottom = bar ? bar.getBoundingClientRect().bottom : 0;
  if (bottom <= 0) return sides;
  return { ...sides, top: Math.max(sides.top ?? 0, bottom + (sides.top ?? 0)) };
}
