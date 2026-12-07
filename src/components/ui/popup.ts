// The look every floating layer shares (menus, context menus, selects,
// popovers), so a row's right-click menu, its ⋯ menu and a select's list are
// one card: Rhea's rounded paper card with a soft ring and shadow, and the
// soft gray highlight (docs/DESIGN.md §7.3).

/** A popup's card. */
export const POPUP_CARD =
  "rounded-2xl bg-raised text-fg shadow-lg outline-none ring-1 ring-fg/5 dark:ring-fg/10";

/**
 * Enter and exit: a quick fade and zoom from 95%, as Rhea's (the `--dur-pop` motion token), from
 * the point it grew out of. Base UI sets the starting and ending styles, and
 * `data-instant` when a close shouldn't animate (a pick, Esc). Under Reduce
 * Motion it only fades, as iOS does (the `!` beats styles.css's blanket
 * `transition: none`). ActionMenu's desktop menu uses these too, so every
 * menu looks and moves the same.
 */
export const POPUP_MOTION =
  "origin-(--transform-origin) transition-[opacity,scale] duration-(--dur-pop) ease-pop data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:scale-95 data-ending-style:opacity-0 data-instant:transition-none motion-reduce:transition-opacity! motion-reduce:duration-(--dur-pop)! motion-reduce:data-starting-style:scale-100 motion-reduce:data-ending-style:scale-100 motion-reduce:data-instant:transition-none!";

/** A menu's card: at least 180px wide, scrolling past the screen's edge. */
export const MENU_POPUP = `${POPUP_CARD} ${POPUP_MOTION} min-w-[180px] max-h-(--available-height) overflow-y-auto overflow-x-hidden p-1 relative isolate`;

/**
 * One row of a menu (Rhea's 28px, 44px on phones). Its highlight is the menu's
 * gliding fill (`GlideFill`); a finger, which the fill skips, gets its own.
 */
export const MENU_ITEM =
  "relative flex min-h-7 max-md:min-h-11 w-full cursor-default select-none items-center gap-2 rounded-xl px-2 py-1.5 text-left text-base outline-none data-disabled:pointer-events-none pointer-coarse:data-highlighted:bg-hover data-disabled:opacity-50 [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0";

/** A hairline between groups of items, edge to edge. */
export const MENU_SEPARATOR = "-mx-1 my-1 h-px bg-hairline/50";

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
