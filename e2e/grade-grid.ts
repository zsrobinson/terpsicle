import { expect, type Locator } from "@playwright/test";

/**
 * The open grade picker's grid (docs/V3.md §2.5): letters three to a row and
 * marks five, each column on one center, every cell one height, and nothing
 * in it wider than its room. In its popover or a phone's sheet.
 */
export async function expectGradeGrid(picker: Locator) {
  const { cells, sideways } = await picker.evaluate((dialog) => ({
    // Untransformed: the popover scales in and the sheet slides.
    cells: [...dialog.querySelectorAll<HTMLElement>("[role=radio]")].map(
      (el) => ({
        name: (el.textContent ?? "").trim(),
        center: el.offsetLeft + el.offsetWidth / 2,
        top: el.offsetTop,
        height: el.offsetHeight,
      }),
    ),
    sideways: [dialog, ...dialog.querySelectorAll<HTMLElement>("*")]
      .filter((el) => el.scrollWidth > el.clientWidth + 1)
      .filter((el) => getComputedStyle(el).overflowX !== "visible")
      .map((el) => `${el.tagName} ${el.scrollWidth}>${el.clientWidth}`),
  }));
  const rows = [...new Set(cells.map((c) => c.top))].map((top) =>
    cells.filter((c) => c.top === top),
  );
  expect(rows.map((row) => row.map((c) => c.name).join(" "))).toEqual([
    "A+ A A-",
    "B+ B B-",
    "C+ C C-",
    "D+ D D-",
    "F XF",
    "P S I NG AUD",
  ]);
  const letters = rows.slice(0, 4);
  // Plain letters over F, and the minuses over XF.
  const columns = [
    letters.map((row) => row[0]),
    [...letters.map((row) => row[1]), rows[4]?.[0]],
    [...letters.map((row) => row[2]), rows[4]?.[1]],
  ];
  for (const column of columns) {
    const centers = column.map((c) => c?.center ?? Number.NaN);
    expect(
      Math.max(...centers) - Math.min(...centers),
      `one column of grades: ${JSON.stringify(column)}`,
    ).toBeLessThanOrEqual(1);
  }
  expect(new Set(cells.map((c) => c.height)).size, "cell heights").toBe(1);
  expect(sideways, "the grade picker scrolls sideways").toEqual([]);
}
