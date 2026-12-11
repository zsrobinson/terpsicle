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

// Review round 11: Register's rows were 84, 84, 84, 100, 84, 84, 68 and
// 84px, its overlaps listed one a line (none on a row without one). Now
// they're on one line on every row, as Courses says a row's problems
// (docs/RULES.md, R-E), so every row is one height.
for (const side of [320, 360, 480] as const)
  test(`Register: every row is one height at the ${side}px sidebar`, async ({
    page,
  }) => {
    const handle = page.getByRole("separator", { name: "Sidebar width" });
    if (side === 360) await handle.dblclick();
    else {
      await handle.focus();
      await page.keyboard.press(side === 320 ? "Home" : "End");
    }
    await page.mouse.move(1200, 880);
    await page.waitForTimeout(300);
    const heights = (await rowBoxes(page)) as { height: number }[];
    expect(heights.length).toBeGreaterThan(4);
    expect(
      new Set(heights.map((r) => Math.round(r.height))).size,
      JSON.stringify(heights.map((r) => Math.round(r.height))),
    ).toBe(1);
  });

// The codes are copy buttons, and look it at rest, on every device (review
// round 12: a mark shown only on hover read as plain words beside a stray
// gap, and a finger never saw it): a quiet fill and a copy mark always,
// which hover and focus strengthen in the same box, so nothing moves.
test("Register: a code looks like a button at rest, and hover and focus strengthen it in place", async ({
  page,
  isMobile,
}) => {
  const code = page.locator("[data-copy-code]").first();
  const look = () =>
    code.evaluate((el) => {
      const mark = el.querySelector<SVGElement>("[data-copy-mark]");
      const m = mark?.getBoundingClientRect();
      const b = el.getBoundingClientRect();
      return {
        fill: getComputedStyle(el).backgroundColor,
        mark: mark ? Number(getComputedStyle(mark).opacity) : -1,
        markColor: mark ? getComputedStyle(mark).color : "",
        markWidth: m ? Math.round(m.width) : 0,
        box: [b.x, b.y, b.width, b.height].map(Math.round),
      };
    });
  await page.mouse.move(1200, 880);
  const rest = await look();
  // At rest, on a phone too: the mark drawn and a fill of its own.
  expect(rest.mark).toBe(1);
  expect(rest.markWidth).toBeGreaterThan(0);
  expect(rest.fill).not.toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
  if (isMobile) return;
  await code.hover();
  await expect.poll(async () => (await look()).fill).not.toBe(rest.fill);
  const hovered = await look();
  expect(hovered.markColor).not.toBe(rest.markColor);
  expect(hovered.box).toEqual(rest.box);
  await page.mouse.move(1200, 880);
  await expect.poll(async () => (await look()).fill).toBe(rest.fill);
  await code.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect.poll(async () => (await look()).fill).not.toBe(rest.fill);
  expect((await look()).box).toEqual(rest.box);
});

// Unchecked, the Registered check is an outline on the row, not a grey
// fill that reads as disabled (review round 11).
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
