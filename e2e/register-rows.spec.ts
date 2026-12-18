import { expect, type Page, test } from "@playwright/test";

// Review r10, the owner's call (docs/RULES.md §1, §8): a Register row
// isn't a target. Its Registered check toggles it, by pointer or keyboard;
// a press on its words does nothing; and a row keeps its height either
// way, so nothing moves under the pointer.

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

// "Backup FC01 · Helena Ferreira, Maeve Brennan": where the names don't fit
// beside the code, they start the next line and the separator goes out of
// sight with them, so no line starts or ends on one.
test("Register: no line starts or ends on a separator", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "the desktop sidebar");
  let broke = 0;
  for (const key of ["Home", "End"]) {
    await page.getByRole("separator", { name: "Sidebar width" }).focus();
    await page.keyboard.press(key);
    await page.waitForTimeout(300);
    const lines = await page
      .locator("[data-testid^='checklist-'] [data-phrase-line]")
      .evaluateAll((all) =>
        all.map((line) => {
          const clip = line.parentElement as HTMLElement;
          const edge = clip.getBoundingClientRect().left;
          const [first, second] = line.querySelectorAll("[data-phrase]");
          const sep = second?.querySelector("[data-phrase-sep]");
          return {
            clips: getComputedStyle(clip).overflowX === "hidden",
            breaks:
              (second?.getBoundingClientRect().top ?? 0) >=
              (first?.getBoundingClientRect().bottom ?? 0) - 1,
            hidden: (sep?.getBoundingClientRect().right ?? 0) <= edge + 0.5,
          };
        }),
      );
    expect(lines.length).toBeGreaterThan(0);
    broke += lines.filter((l) => l.breaks).length;
    for (const l of lines)
      expect(l, key).toEqual({
        clips: true,
        breaks: l.breaks,
        hidden: l.breaks,
      });
  }
  expect(
    broke,
    "a backup whose names take a line of their own",
  ).toBeGreaterThan(0);
});

// The codes read as text at rest and each copies itself: hover and focus
// fill it in the same box, so nothing moves.
test("Register: hover and focus fill a code in place", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "a mouse's hover");
  const code = page.locator("[data-copy-code]").first();
  const look = () =>
    code.evaluate((el) => {
      const b = el.getBoundingClientRect();
      return {
        fill: getComputedStyle(el).backgroundColor,
        box: [b.x, b.y, b.width, b.height].map(Math.round),
      };
    });
  await page.mouse.move(1200, 880);
  const rest = await look();
  await code.hover();
  await expect.poll(async () => (await look()).fill).not.toBe(rest.fill);
  expect((await look()).box).toEqual(rest.box);
  await page.mouse.move(1200, 880);
  await expect.poll(async () => (await look()).fill).toBe(rest.fill);
  await code.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect.poll(async () => (await look()).fill).not.toBe(rest.fill);
  expect((await look()).box).toEqual(rest.box);
});

// Unchecked, the Registered check is an outline on the row, not a grey
// fill that reads as disabled.
test("Register: an unchecked check is an outline, not a grey fill", async ({
  page,
}) => {
  const box = page.getByRole("checkbox", { name: /^Registered for / }).first();
  await page.mouse.move(1200, 880);
  const style = await box.evaluate((el) => {
    const s = getComputedStyle(el);
    return {
      fill: s.backgroundColor,
      border: s.borderTopColor,
      opacity: s.opacity,
    };
  });
  expect(style.fill).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
  expect(style.border).not.toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
  expect(style.opacity).toBe("1");
});
