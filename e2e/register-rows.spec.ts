import { expect, type Page, test } from "@playwright/test";

// Review r10, the owner's call (docs/RULES.md, C5, R-A): a Register row
// isn't a target. Its Registered check toggles it, by pointer or keyboard;
// a press on its words does nothing; and a row keeps its height either
// way, so nothing moves under the pointer (a click on ENGL393 shrank its
// row 72 to 52px and a second click at the same spot checked CMSC330).

async function rowBoxes(page: Page) {
  return page.evaluate(`[...document.querySelectorAll("[data-testid^='checklist-']")].map((r) => {
    const b = r.getBoundingClientRect();
    return { key: r.dataset.testid, y: b.y, height: b.height };
  })`);
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/schedule/register?demo=1");
  await expect(page.locator("[data-testid^='checklist-']").nth(4)).toBeVisible({
    timeout: 20_000,
  });
});

test("Register: checking a row moves no row, and its words don't check it", async ({
  page,
}) => {
  const rows = page.locator("[data-testid^='checklist-']");
  const before = await rowBoxes(page);
  const first = rows.first();
  const box = await first.boundingBox();
  if (!box) throw new Error("not drawn");
  // The row's words, away from its codes and its check.
  await page.mouse.click(box.x + box.width * 0.6, box.y + box.height - 6);
  await expect(first).not.toHaveAttribute("data-registered", "");
  await first.getByRole("checkbox", { name: /^Registered for / }).click();
  await expect(first).toHaveAttribute("data-registered", "");
  expect(await rowBoxes(page), "checked").toEqual(before);
  // Every row checked, then the first unchecked: still the same boxes.
  for (const box of await page
    .getByRole("checkbox", { name: /^Registered for / })
    .all())
    await box.check();
  expect(await rowBoxes(page), "all checked").toEqual(before);
  await first.getByRole("checkbox", { name: /^Registered for / }).uncheck();
  expect(await rowBoxes(page), "unchecked").toEqual(before);
});

test("Register: the check works from the keyboard, and the row takes no fill", async ({
  page,
}) => {
  const row = page.locator("[data-testid^='checklist-']").nth(1);
  const check = row.getByRole("checkbox", { name: /^Registered for / });
  await check.focus();
  await page.keyboard.press("Space");
  await expect(row).toHaveAttribute("data-registered", "");
  await page.keyboard.press("Space");
  await expect(row).not.toHaveAttribute("data-registered", "");
  // C5: the row isn't a target, so no gliding fill comes to it.
  const box = await row.boundingBox();
  if (!box) throw new Error("not drawn");
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height - 6);
  await page.waitForTimeout(250);
  expect(
    await row.evaluate(
      (el) =>
        el
          .closest("[data-glide]")
          ?.querySelector<HTMLElement>(":scope > [data-glide-fill]")?.dataset
          .shown === "true",
    ),
  ).toBe(false);
  expect(await row.evaluate((el) => getComputedStyle(el).cursor)).not.toBe(
    "pointer",
  );
});
