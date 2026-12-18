import { expect, test } from "@playwright/test";

// A phone's day picker fits its row with room to spare, down to 320: never
// a sideways scroll (review round 6: 216px of days in 212 at 375). The
// row is the days' alone; Day and Week are in the drawer's corner.

for (const width of [320, 360, 375, 390, 414])
  test(`the day picker fits at ${width}px`, { tag: "@phone" }, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/schedule?demo=1");
    const days = page.getByRole("radiogroup", { name: "Day" });
    await expect(days).toBeVisible({ timeout: 20_000 });
    const fit = await days.evaluate((group) => {
      const row = group.parentElement as HTMLElement;
      const box = row.getBoundingClientRect();
      // Each segment's words or icon inside its own box (a range leaves
      // out the touch area a phone's segment draws past its edges).
      const overflow = [...row.querySelectorAll<HTMLElement>("button")]
        .map((button) => {
          const range = document.createRange();
          range.selectNodeContents(button);
          const words = range.getBoundingClientRect();
          const own = button.getBoundingClientRect();
          return words.left < own.left - 0.5 || words.right > own.right + 0.5
            ? `${button.textContent || button.getAttribute("aria-label")}: ${Math.round(words.width)} in ${Math.round(own.width)}`
            : null;
        })
        .filter((it) => it !== null);
      if (group.scrollWidth > group.clientWidth + 1)
        overflow.push(`days ${group.scrollWidth} in ${group.clientWidth}`);
      const right = Math.max(
        ...[...row.children].map((c) => c.getBoundingClientRect().right),
      );
      return { overflow, room: Math.round(box.right - right) };
    });
    expect(fit.overflow).toEqual([]);
    // Inside the row's own padding, with nothing pressed against its end.
    expect(fit.room).toBeGreaterThanOrEqual(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  });

test("a phone's day says which classes overlap, in words", {
  tag: "@phone",
}, async ({ page }) => {
  // Review round 20, a Wednesday at 390: STAT400 and CMSC351, both
  // 10–10:50am, were listed one after the other with nothing marking the
  // clash. The demo's ENGL393 0101 overlaps CMSC330's TuTh 9:30am lecture.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/schedule?demo=1");
  const days = page.getByRole("radiogroup", { name: "Day" });
  await expect(days).toBeVisible({ timeout: 20_000 });
  await days.getByRole("radio", { name: /^Tuesday/ }).click();
  const day = page.getByRole("region", { name: "Tuesday's classes" });
  const card = (code: string) =>
    day.getByRole("button", { name: new RegExp(`^${code} \\d{4}, `) }).first();
  await expect(card("CMSC330")).toContainText("Overlaps ENGL393");
  await expect(card("ENGL393")).toContainText("Overlaps CMSC330");
  await expect(card("CMSC330")).toHaveAccessibleName(/, overlaps ENGL393\b/);
  // Still one line's room: nothing sideways.
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
