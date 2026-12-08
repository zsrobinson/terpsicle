import type { DrawerSnap } from "~/core/schema";

// The phone drawer's heights, apart from the drawer itself
// (~/components/workbench/drawer.tsx, on Base UI's Drawer), which loads only
// on phones: the shell and the calendar size themselves around it on every
// screen. Where it rests is on `<html data-drawer-snap>` while it's up.

/**
 * The resting row (the tool's name and its status, under the grabber's
 * bar: docs/PRODUCT-MODEL.md §2.3), 56px at the default text size. It's
 * sized in rem, so it's `PEEK_REM`rem in CSS and grows with the person's
 * text size (`peekHeight()` measures it). At peek the drawer is this much
 * plus the tab bar and the home indicator's inset under it, which it rests
 * on: `calc(3.5rem + var(--tab-bar-height) + var(--safe-bottom))`.
 */
export const PEEK_REM = 3.5;
export const PEEK_HEIGHT = PEEK_REM * 16;
/**
 * The family bar, under the status bar's inset (`--safe-top`), at the
 * default text size: it's 3rem, so it grows with the person's text size
 * (`topBarHeight()` measures it).
 */
export const TOP_BAR_HEIGHT = 48;
/**
 * The phone's tab bar over the home indicator (~/components/tab-bar), at the
 * default text size: styles.css's `--tab-bar-height` (3.125rem, so it grows
 * with the text as the bar's own rows do) on pages that have it, 0 on the
 * rest.
 */
export const TAB_BAR_HEIGHT = 50;

/**
 * Under this height (a laptop at 400% zoom is 256px), half the screen can't
 * show a panel under the drawer's header, so "half" opens it all the way.
 */
const SHORT_VIEWPORT = 480;

/**
 * What covers the screen's edges, in px: the safe areas' insets
 * (styles.css), 0 where there are none, and the tab bar (`tabBar`, its
 * `--tab-bar-height`), 0 where the page has none.
 */
export interface SafeInsets {
  top: number;
  bottom: number;
  tabBar: number;
  /** The family bar's height, when measured (large text makes it taller). */
  topBar?: number;
  /** The resting row's height, when measured (`peekHeight()`). */
  peek?: number;
}

/**
 * How tall the drawer is at each snap, for a layout viewport `viewport` px
 * tall: full reaches the family bar, under the status bar's inset (the tab
 * bar steps aside for it); peek keeps its row above the tab bar and the
 * home indicator's inset.
 */
export function snapHeights(
  viewport: number,
  safe: Partial<SafeInsets> = {},
): Record<DrawerSnap, number> {
  const full = viewport - (safe.topBar ?? TOP_BAR_HEIGHT) - (safe.top ?? 0);
  const peek =
    (safe.peek ?? PEEK_HEIGHT) + (safe.tabBar ?? 0) + (safe.bottom ?? 0);
  return {
    peek,
    half: viewport < SHORT_VIEWPORT ? full : Math.round(viewport * 0.5),
    full,
  };
}

/** The root's font size in px: 16 unless the person set their own. */
function remPx(): number {
  if (typeof document === "undefined") return 16;
  const rem = Number.parseFloat(
    getComputedStyle(document.documentElement).fontSize,
  );
  return rem > 0 ? rem : 16;
}

/** The family bar's height at the root's text size: 3rem. */
export function topBarHeight(): number {
  return (TOP_BAR_HEIGHT / 16) * remPx();
}

/** The resting row's height at the root's text size: `PEEK_REM`rem. */
export function peekHeight(): number {
  return PEEK_REM * remPx();
}

/** The tab bar's height on this page, from styles.css: 0 where it has none. */
export function tabBarHeight(): number {
  if (typeof document === "undefined") return 0;
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue("--tab-bar-height")
    .trim();
  const n = Number.parseFloat(value) || 0;
  // A custom property comes back as written: rem on a phone, 0px elsewhere.
  return value.endsWith("rem") ? n * remPx() : n;
}
