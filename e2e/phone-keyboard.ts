import type { Page } from "@playwright/test";

// Headless Chromium has no on-screen keyboard, so this fakes one the way a
// phone reports it (~/lib/keyboard): the visual viewport gets shorter and
// fires `resize`, while the layout viewport (`innerHeight`) stays put.

/** Shows (px > 0) or hides (0) a keyboard `px` tall. */
export async function keyboard(page: Page, px: number): Promise<void> {
  await page.evaluate((height) => {
    const vv = window.visualViewport;
    if (!vv) throw new Error("no visualViewport");
    Object.defineProperty(vv, "height", {
      configurable: true,
      get: () => window.innerHeight - height,
    });
    vv.dispatchEvent(new Event("resize"));
  }, px);
}
