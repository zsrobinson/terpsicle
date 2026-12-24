// Printing (src/styles/print.css has the rest): a page goes to paper in its
// light colors whatever the theme, as ink on white. The dark theme's pale
// words are near nothing once a printer leaves out the fill behind them.

let installed = false;

/** Turns the dark theme off as the page prints, and back on after. */
export function installPrint(): void {
  if (installed) return;
  installed = true;
  const root = document.documentElement;
  let dark = false;
  window.addEventListener("beforeprint", () => {
    // Twice in a row (a preview redone) mustn't forget it was dark.
    dark ||= root.classList.contains("dark");
    root.classList.remove("dark");
  });
  window.addEventListener("afterprint", () => {
    if (dark) root.classList.add("dark");
    dark = false;
  });
}
