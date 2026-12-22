// Whether an Android emulator has finished starting: booted, with SystemUI
// up and drawing the status bar. A half-started one runs Chrome under a
// status bar that isn't there (run 51016410562: a black band, and the page
// saw a 24px top inset it never has on a phone), so every scenario's
// measurements would be of the emulator, not the page.

export interface SystemUiState {
  /** `getprop sys.boot_completed`. */
  bootCompleted: string;
  /** `pidof com.android.systemui`: empty when it isn't running. */
  systemUiPid: string;
  /** A blank page's `env(safe-area-inset-top)`, in CSS pixels. */
  insetTop: number;
}

/** What's wrong with the emulator, in a sentence, or null when it's ready. */
export function systemUiProblem(state: SystemUiState): string | null {
  if (state.bootCompleted.trim() !== "1")
    return "the emulator hasn't finished booting (sys.boot_completed isn't 1)";
  if (state.systemUiPid.trim() === "")
    return "SystemUI isn't running, so there's no status bar";
  // Chrome sits below a drawn status bar: a page's top inset is 0.
  if (state.insetTop > 0)
    return `SystemUI isn't drawing the status bar: a blank page has a ${state.insetTop}px top inset, where it has none on a started phone`;
  return null;
}

/** A blank page that measures its top inset into `#inset`'s height. */
export const INSET_PAGE = `data:text/html,${encodeURIComponent(
  '<meta name="viewport" content="width=device-width, viewport-fit=cover"><div id="inset" style="height: env(safe-area-inset-top, 0px)"></div>',
)}`;
