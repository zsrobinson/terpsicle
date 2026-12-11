import { expect, test } from "@playwright/test";

// The hint over the week (`CanvasHint`; review round 11): it isn't a
// control, so it has a card's corner, not a pill's; below 1024px its words
// wrap to two whole lines; and the week holds that room for it, so the
// grid doesn't move as it comes and goes (a two-line hint pushed the grid
// 9 to 13px down at 768 and 390px).

for (const width of [1280, 768, 390])
  test(`the week's hint is a card that wraps whole and moves nothing, at ${width}px`, async ({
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
    const grid = page.locator("[data-hour-height]").first();
    await page.waitForTimeout(400);
    const look = await hint.evaluate((el) => {
      // Its words: not a button, whose hit area reaches past its box.
      const cut = [...el.querySelectorAll<HTMLElement>("*")].filter(
        (e) =>
          e.innerText.trim() !== "" &&
          !e.closest("button") &&
          !e.querySelector("button") &&
          getComputedStyle(e).display !== "inline" &&
          (e.scrollHeight > e.clientHeight + 1 ||
            e.scrollWidth > e.clientWidth + 1),
      );
      return {
        radius: getComputedStyle(el).borderTopLeftRadius,
        height: el.getBoundingClientRect().height,
        cut: cut.map((e) => e.innerText.slice(0, 40)),
      };
    });
    expect(look.radius).toBe("14px");
    expect(look.cut).toEqual([]);
    // Each hint in turn, then none: the grid where it was throughout.
    const top = (await grid.boundingBox())?.y;
    for (let i = 0; i < 8 && (await hint.count()) > 0; i++) {
      await hint.getByRole("button", { name: "Got it" }).click();
      await page.waitForTimeout(300);
      expect((await grid.boundingBox())?.y, `hint ${look.height}px`).toBe(top);
    }
    await expect(hint).toHaveCount(0);
  });
