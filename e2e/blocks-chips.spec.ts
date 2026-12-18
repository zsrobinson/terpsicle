import { expect, type Locator, type Page, test } from "@playwright/test";

// A block's days and suggested names are rows of equal columns (docs/RULES.md, C1):
// all seven days on one line, as wide as each other, from the narrowest
// sidebar (320px) to the default (360px), and no name left alone on a
// line. Toggling a day moves nothing.

let errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

interface Box {
  top: number;
  left: number;
  width: number;
}

/** Each button's box in a group, to a tenth of a pixel. */
const boxes = (group: Locator): Promise<Box[]> =>
  group.evaluate((el) =>
    [...el.querySelectorAll("button")].map((b) => {
      const r = b.getBoundingClientRect();
      const tenth = (n: number) => Math.round(n * 10) / 10;
      return { top: tenth(r.top), left: tenth(r.left), width: tenth(r.width) };
    }),
  );

const sidebarWidth = async (page: Page) =>
  Math.round(
    (await page.getByRole("complementary", { name: "Sidebar" }).boundingBox())
      ?.width ?? 0,
  );

test.describe("desktop", () => {
  test.skip(({ isMobile }) => isMobile, "the desktop sidebar's widths");

  for (const width of [320, 360]) {
    test(`a block's seven days share one line, equal widths, in a ${width}px sidebar`, {
      tag: "@critical",
    }, async ({ page }) => {
      await page.goto("/schedule/block/new?demo=1");
      const days = page.getByRole("group", { name: "Days" });
      await expect(days.getByRole("button")).toHaveCount(7);
      // The sidebar's saved width loads after paint and would undo a width
      // set before it, so wait for it, then drag the edge as a person would.
      await expect
        .poll(() => sidebarWidth(page), { timeout: 15_000 })
        .toBe(360);
      if (width !== 360) {
        const handle = page.getByRole("separator", { name: "Sidebar width" });
        const box = await handle.boundingBox();
        if (!box) throw new Error("no resize handle");
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + width - 360, y, { steps: 2 });
        await page.mouse.up();
        await expect.poll(() => sidebarWidth(page)).toBe(width);
        // Off the handle, so nothing over the sidebar is hovered.
        await page.mouse.move(1200, 600);
      }

      const before = await boxes(days);
      expect(new Set(before.map((b) => b.top)).size).toBe(1);
      for (const b of before)
        expect(b.width).toBeCloseTo(before[0]?.width ?? Number.NaN, 0);
      // They fill the row: none runs past the group's end.
      const row = await days.boundingBox();
      const last = before.at(-1);
      expect(last && row ? last.left + last.width : 0).toBeLessThanOrEqual(
        (row?.x ?? 0) + (row?.width ?? 0) + 0.5,
      );

      // Toggling a day moves nothing.
      await days.getByRole("button", { name: "Fri" }).click();
      await expect(days.getByRole("button", { name: "Fri" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(await boxes(days)).toEqual(before);

      // No suggested name alone on a line.
      const names = await boxes(
        page.getByRole("radiogroup", { name: "Suggested names" }),
      );
      expect(names).toHaveLength(4);
      const lines = new Map<number, number>();
      for (const p of names) lines.set(p.top, (lines.get(p.top) ?? 0) + 1);
      for (const count of lines.values()) expect(count).toBeGreaterThan(1);
    });
  }
});
