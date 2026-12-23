import type { Page } from "@playwright/test";

/** The text face's address, from the first page asked. */
let faceHref: string | undefined;

/**
 * Puts the text face in the browser's cache, as every visit after the first
 * has it. It's `font-display: optional` (src/styles/fonts.css), so a new
 * browser draws a page in the stand-in where the face loses the race to the
 * first paint, and what's measured or captured would be either by chance.
 * e2e/header-first-paint.spec.ts covers a first visit.
 */
export async function haveTextFace(page: Page): Promise<void> {
  if (!faceHref) {
    const html = await (await page.request.get("/privacy")).text();
    const link = /<link[^>]*rel="preload"[^>]*as="font"[^>]*>/.exec(html)?.[0];
    faceHref = link && /href="([^"]+)"/.exec(link)?.[1];
    if (!faceHref) throw new Error("/privacy preloads no font");
  }
  await page.goto("/robots.txt");
  // As a font, not a fetch: the browser saves the two apart.
  await page.evaluate(async (href) => {
    await new FontFace("Geist", `url("${href}")`).load();
  }, faceHref);
}
