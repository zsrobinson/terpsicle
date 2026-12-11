import { expect, type Locator, type Page, test } from "@playwright/test";
import { openClassBlock } from "./schedule-calendar";

// The hint over the week (`CanvasHint`): it isn't a control, so it has a
// card's corner, not a pill's (review round 11); it's one line at every
// width, its words whole or in their short form, never cut and never
// wrapped (two lines at 768 and 390px read as a banner, review round 12);
// and the week holds that one line's room for it, so the grid doesn't move
// as it comes and goes.

/** One hint's look: its height, its words' lines and what's cut of them. */
async function lookAt(hint: Locator) {
  return hint.evaluate((el) => {
    // The rows its words take, from every shown text's own boxes, the
    // button's aside: a row starts where one sits 8px or more below the last.
    const linesOf = (root: Element) => {
      const tops: number[] = [];
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walk.nextNode(); node; node = walk.nextNode()) {
        const parent = node.parentElement;
        if (
          !parent ||
          parent.closest("button") ||
          getComputedStyle(parent).visibility === "hidden" ||
          (node.textContent ?? "").trim() === ""
        )
          continue;
        const r = document.createRange();
        r.selectNodeContents(node);
        for (const rect of r.getClientRects())
          if (rect.width > 0) tops.push(rect.top);
      }
      tops.sort((a, b) => a - b);
      return tops.filter((t, i) => i === 0 || t - (tops[i - 1] ?? t) >= 8)
        .length;
    };
    // Every box that clips its words (`truncate`, a line clamp): the words
    // past it by any fraction of a pixel show "…", which the box's
    // whole-pixel scrollWidth misses.
    const cut = [...el.querySelectorAll<HTMLElement>("*")]
      .filter(
        (e) =>
          !e.closest("button") &&
          e.getClientRects().length > 0 &&
          getComputedStyle(e).visibility !== "hidden" &&
          getComputedStyle(e).overflowX !== "visible" &&
          e.innerText.trim() !== "",
      )
      .filter((e) => {
        const range = document.createRange();
        range.selectNodeContents(e);
        const text = range.getBoundingClientRect();
        const box = e.getBoundingClientRect();
        return (
          text.width > box.width + 0.01 || e.scrollHeight > e.clientHeight + 1
        );
      })
      .map((e) => e.innerText.slice(0, 50));
    const button = el.querySelector("button")?.innerText ?? "";
    return {
      radius: getComputedStyle(el).borderTopLeftRadius,
      height: el.getBoundingClientRect().height,
      words: (el as HTMLElement).innerText.replace(button, "").trim(),
      lines: linesOf(el),
      cut,
    };
  });
}

async function expectOneLine(hint: Locator, at: string) {
  const look = await lookAt(hint);
  expect(look.radius, at).toBe("14px");
  expect(look.words, at).not.toBe("");
  expect(look.lines, `${at}: "${look.words}"`).toBe(1);
  expect(look.cut, `${at}: "${look.words}"`).toEqual([]);
  // One line is 34px, whatever it holds: words alone or with "Got it".
  expect(look.height, `${at}: "${look.words}"`).toBe(34);
}

const gridTop = async (page: Page) =>
  (await page.locator("[data-hour-height]").first().boundingBox())?.y;

for (const width of [1280, 768, 390])
  test(`the week's hint is one whole line and moves nothing, at ${width}px`, async ({
    page,
    isMobile,
  }) => {
    // A phone's width on the phone project; the rest on a computer.
    test.skip(isMobile !== (width === 390), "the phone project is 390px");
    if (!isMobile) await page.setViewportSize({ width, height: 860 });
    await page.goto("/schedule?demo=1");
    // A phone opens on its day: the hint is the week's.
    if (isMobile) await page.getByRole("radio", { name: /^Week/ }).click();
    const hint = page.locator("[data-canvas-hint]");
    await expect(hint).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(400);
    // Each hint in turn, then none: the grid where it was throughout.
    const top = await gridTop(page);
    let seen = 0;
    for (let i = 0; i < 8 && (await hint.count()) > 0; i++) {
      await expectOneLine(hint, `${width}px, hint ${i + 1}`);
      expect(await gridTop(page), `${width}px, hint ${i + 1}`).toBe(top);
      await hint.getByRole("button", { name: "Got it" }).click();
      await page.waitForTimeout(300);
      seen++;
    }
    expect(seen).toBeGreaterThan(1);
    await expect(hint).toHaveCount(0);
    expect(await gridTop(page), `${width}px, no hint`).toBe(top);

    // A course's sections over the week: the longest hint, one line too.
    await openClassBlock(
      page,
      page
        .getByRole("region", { name: "Week calendar" })
        .getByRole("button", { name: /^CMSC351 0301/ })
        .first(),
    );
    await expect(hint).toContainText(/CMSC351/);
    await page.waitForTimeout(300);
    await expectOneLine(hint, `${width}px, CMSC351's sections`);
    // A phone's week drops its Day/Week switch while a course is open, so
    // only a computer's grid is where it was.
    if (!isMobile)
      expect(await gridTop(page), `${width}px, CMSC351's sections`).toBe(top);
  });
