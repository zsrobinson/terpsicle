import type { RefCallback } from "react";

// A phone drawer pulled all the way up puts a panel's pinned footer at the
// screen's bottom, where toasts rest. The footer says how tall it is
// (`--panel-footer-height` on <html>), and the toasts' one offset
// (src/styles.css, `--toast-lift`) adds it. Measured, since a footer is as
// tall as its buttons and the person's text size make it, and 0 while its
// panel is hidden behind another.

const heights = new Map<Element, number>();

function write() {
  const tallest = Math.max(0, ...heights.values());
  const { style } = document.documentElement;
  if (tallest > 0) style.setProperty("--panel-footer-height", `${tallest}px`);
  else style.removeProperty("--panel-footer-height");
}

/** For a panel's pinned footer: toasts over a full drawer rest above it. */
export const toastsAboveFooter: RefCallback<HTMLElement> = (footer) => {
  if (
    !footer?.closest("[data-workbench-drawer]") ||
    typeof ResizeObserver === "undefined"
  )
    return;
  const observer = new ResizeObserver(() => {
    heights.set(footer, footer.offsetHeight);
    write();
  });
  observer.observe(footer, { box: "border-box" });
  return () => {
    observer.disconnect();
    heights.delete(footer);
    write();
  };
};
