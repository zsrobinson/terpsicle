import { expect, type Page, test } from "@playwright/test";
import { encodeShare } from "../src/core/share/share";

// The Courses tab's seat lines lay out one way (docs/RULES.md, R-E): every
// row's meter beside its words, or every row's over them. Review round 20:
// at 1280 with the sidebar at its narrowest, CMSC351's "Seats 150 · Open 0
// · Waitlist unknown" put its meter on a line of its own (a 114px row)
// while CMSC330's "Seats 30 · …" kept meter and words together (104px).

const sidebar = (page: Page) =>
  page.getByRole("complementary", { name: "Sidebar" });
const widthOf = async (page: Page) =>
  Math.round((await sidebar(page).boundingBox())?.width ?? 0);

/** The page at 1280, its sidebar dragged to `width`, as a person would. */
async function openAt(page: Page, path: string, width: number) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(path);
  await expect.poll(() => widthOf(page)).toBe(360);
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
    await expect.poll(() => widthOf(page)).toBe(width);
  }
  await page.mouse.move(1200, 880);
}

// Eight courses, seat counts of one, two and three digits.
const EIGHT = encodeShare({
  v: 1,
  termId: "202701",
  sections: [
    "CMSC351-0301",
    "CMSC330-0103",
    "STAT400-0101",
    "ENGL393-0101",
    "ECON200-0101",
    "PSYC100-0101",
    "HIST200-0101",
    "MATH240-0101",
  ],
});

/** Each placed row's seat line: whether its meter sits beside its words, and the row's height. */
const seatLines = (page: Page) =>
  page.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLElement>(
        'ul[aria-label^="Courses in"] > li',
      ),
    ].map((li) => {
      const line = li.querySelector<HTMLElement>("[data-seat-level]");
      const [meter, words] = line ? [...line.children] : [];
      const m = meter?.getBoundingClientRect();
      // The words' first line.
      const range = document.createRange();
      if (words) range.selectNodeContents(words);
      const w = [...range.getClientRects()][0];
      return {
        row: li.textContent?.slice(0, 8) ?? "",
        beside:
          m && w
            ? Math.abs(m.top + m.height / 2 - (w.top + w.height / 2)) < 6
            : null,
        height: Math.round(li.getBoundingClientRect().height),
      };
    }),
  );

for (const path of [
  "/schedule/courses?demo=1",
  `/schedule/courses?plan=${EIGHT}`,
])
  for (const width of [320, 340, 360, 480]) {
    test(`every Courses row's seats lay out one way at the ${width}px sidebar (${path.includes("demo") ? "demo" : "eight"})`, async ({
      page,
      isMobile,
    }) => {
      test.skip(isMobile, "the desktop sidebar's widths");
      await openAt(page, path, width);
      await expect(
        page.locator('ul[aria-label^="Courses in"] [data-seat-level]').first(),
      ).toBeVisible();
      // Seats in (a meter, or words past "Seats unknown").
      await page.waitForTimeout(500);
      const lines = await seatLines(page);
      expect(lines.length).toBeGreaterThan(1);
      const laid = lines.filter((l) => l.beside !== null);
      expect(
        new Set(laid.map((l) => l.beside)).size,
        JSON.stringify(lines),
      ).toBe(1);
      expect(
        new Set(lines.map((l) => l.height)).size,
        JSON.stringify(lines),
      ).toBe(1);
    });
  }
