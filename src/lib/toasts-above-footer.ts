import type { RefCallback } from "react";

// A phone drawer pulled all the way up puts a panel's pinned footer at the
// screen's bottom, where toasts rest. The footer says how tall it is
// (`--panel-footer-height` on <html>), and the toasts' one offset
// (src/styles.css, `--toast-lift`) adds it. Measured, since a footer is as
// tall as its buttons and the person's text size make it.
//
// Only the footer you can see counts. A workbench keeps the panels you've
// been to laid out under the one that's open, unseen and `inert`
// (~/features/schedule/sidebar), so a hidden footer is as tall as ever and
// its size never says it went.

// The week's "No set time" strip is the same on a computer: a toast rests
// above it (`--bottom-strip-height`), and it's as many lines as its courses.

const heights = new Map<Element, number>();

function write() {
  const tallest = Math.max(0, ...heights.values());
  const { style } = document.documentElement;
  if (tallest > 0) style.setProperty("--panel-footer-height", `${tallest}px`);
  else style.removeProperty("--panel-footer-height");
}

/** For a panel's pinned footer: toasts over a full drawer rest above it. */
export const toastsAboveFooter: RefCallback<HTMLElement> = (footer) => {
  const drawer = footer?.closest("[data-workbench-drawer]");
  if (!footer || !drawer || typeof ResizeObserver === "undefined") return;
  const measure = () => {
    const inert = footer.closest("[inert]");
    // Past the drawer, it's a dialog over the page, not a panel put away.
    const away = inert !== null && drawer.contains(inert);
    heights.set(footer, away ? 0 : footer.offsetHeight);
    write();
  };
  const size = new ResizeObserver(measure);
  size.observe(footer, { box: "border-box" });
  // The panel's layer going under another, or coming back.
  const layers = new MutationObserver(measure);
  layers.observe(drawer, { subtree: true, attributeFilter: ["inert"] });
  return () => {
    size.disconnect();
    layers.disconnect();
    heights.delete(footer);
    write();
  };
};

/** For the strip along a week's foot: a computer's toasts rest above it. */
export const toastsAboveStrip: RefCallback<HTMLElement> = (strip) => {
  if (!strip || typeof ResizeObserver === "undefined") return;
  const { style } = document.documentElement;
  const size = new ResizeObserver(() =>
    style.setProperty("--bottom-strip-height", `${strip.offsetHeight}px`),
  );
  size.observe(strip, { box: "border-box" });
  return () => {
    size.disconnect();
    style.removeProperty("--bottom-strip-height");
  };
};
