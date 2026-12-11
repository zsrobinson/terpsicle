import { expect, test } from "@playwright/test";

// Review r9 (docs/RULES.md, C4): every segmented control has the kit's own
// segment hover. Travel's Slower, Faster and "+2 min" matched :hover but
// stayed transparent: the kit's segment had no hover fill at all, only
// darker words. A hovered segment is a step off the track within a frame,
// in both themes; the current one stays raised.

for (const scheme of ["light", "dark"] as const) {
  test(`Travel's segments light under the pointer (${scheme})`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "a pointer's hover, on a desktop");
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/schedule/travel?demo=1");
    await page
      .getByRole("button", { name: /Typical pace · no extra time/ })
      .click();
    for (const name of [/^Slower/, /^Faster/, /^\+2 min/]) {
      const segment = page.getByRole("radio", { name }).first();
      await expect(segment).toBeVisible();
      await expect(segment).not.toHaveAttribute("aria-checked", "true");
      const rest = await segment.evaluate(
        (el) => getComputedStyle(el).backgroundColor,
      );
      const box = await segment.boundingBox();
      if (!box) throw new Error("not drawn");
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      // One frame after the pointer arrives: already off the rest colour.
      const hovered = await segment.evaluate(
        (el) =>
          new Promise<string>((done) =>
            requestAnimationFrame(() =>
              requestAnimationFrame(() =>
                done(getComputedStyle(el).backgroundColor),
              ),
            ),
          ),
      );
      expect(hovered, `${name} under the pointer`).not.toBe(rest);
      await page.mouse.move(0, 0);
    }
  });
}
