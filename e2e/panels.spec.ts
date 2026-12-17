import { expect, type Page, test } from "@playwright/test";
import { openScheduleTool } from "./sidebar";

// One separator rule in the sidebar's panels (docs/RULES.md, R-D): a 1px
// hairline between sections, before every section label after the first,
// and never a line inside a section. `SectionHeader` draws the rule
// (src/components/panel.tsx), so every panel gets it; this walks the
// scheduler's tabs, a course's details and Plan's Progress at 1440 and
// lists what breaks either half.

test.use({ viewport: { width: 1440, height: 900 } });

const TABS = [
  "Courses",
  "Search",
  "Problems",
  "Travel",
  "Blocks",
  "Generate",
  "Register",
];

/**
 * In every visible panel body: the section labels after the first without
 * a 1px rule above them, and the full-width horizontal borders that aren't
 * a section's rule (one inside a section).
 */
async function ruleProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const shown = (el: Element) => {
      const box = el.getBoundingClientRect();
      return (
        box.width > 0 &&
        box.height > 0 &&
        !el.closest("[inert], [aria-hidden=true]")
      );
    };
    const words = (el: Element) =>
      ((el as HTMLElement).innerText ?? "").split("\n")[0]?.slice(0, 40);
    for (const body of document.querySelectorAll("[data-panel-body]")) {
      if (!shown(body)) continue;
      const labels = [...body.querySelectorAll("[data-section-header]")].filter(
        shown,
      );
      for (const label of labels.slice(1)) {
        const rule = getComputedStyle(label, "::before");
        const drawn =
          rule.content !== "none" &&
          rule.height === "1px" &&
          rule.top === "-1px" &&
          rule.backgroundColor !== "rgba(0, 0, 0, 0)";
        if (!drawn) out.push(`"${words(label)}" has no rule above it`);
      }
      for (const el of body.querySelectorAll<HTMLElement>("*")) {
        if (el.closest("[data-section-header]") || !shown(el)) continue;
        if (el.getBoundingClientRect().width < body.clientWidth - 1) continue;
        const style = getComputedStyle(el);
        for (const side of ["Top", "Bottom"] as const) {
          const width = Number.parseFloat(style[`border${side}Width`]);
          const color = style[`border${side}Color`];
          if (
            width > 0 &&
            style[`border${side}Style`] !== "none" &&
            color !== "transparent" &&
            !color.endsWith(", 0)")
          )
            out.push(
              `a ${side.toLowerCase()} rule inside a section: ${el.tagName.toLowerCase()} "${words(el)}"`,
            );
        }
      }
    }
    return out;
  });
}

/**
 * The y of the title of the panel header at the top of the sidebar, to the
 * half pixel: every tab's, a status line under it or not.
 */
function titleY(page: Page): Promise<number | null> {
  return page.evaluate(() => {
    const header = document
      .elementFromPoint(250, 60)
      ?.closest<HTMLElement>("[data-panel-header]");
    const title = header?.querySelector("h2");
    if (!title) return null;
    return Math.round(title.getBoundingClientRect().y * 2) / 2;
  });
}

test("the scheduler's panels draw one rule between sections and none inside one", {
  tag: "@critical",
}, async ({ page, isMobile }) => {
  test.skip(isMobile, "the sidebar's panels at 1440");
  const found: string[] = [];
  const titles = new Map<string, number>();
  await page.goto("/schedule?demo=1");
  // A second plan, so the panels' plan headings carry "Main schedule": a
  // heading with a badge sits where one without does.
  const bar = page.locator('[data-slot="app-bar"]');
  await bar
    .getByRole("button", { name: "New schedule" })
    .click({ timeout: 20_000 });
  await page.getByRole("menuitem", { name: /^Empty schedule/ }).click();
  await bar
    .getByRole("button", { name: "Schedule A", exact: true })
    .filter({ visible: true })
    .click();
  for (const tab of TABS) {
    await openScheduleTool(page, false, tab);
    await expect(
      page.locator("[data-slot=row-skeleton], [data-slot=page-skeleton]"),
    ).toHaveCount(0, { timeout: 20_000 });
    // Every panel's title on one line across the tabs, with a status line
    // under it or without (Generate has none): one header.
    const y = await titleY(page);
    if (y !== null) titles.set(tab, y);
    for (const problem of await ruleProblems(page))
      found.push(`${tab}: ${problem}`);
  }
  // Search opens on its field, with no title; every other tab has one.
  expect(
    [...titles.keys()],
    `panel titles at ${JSON.stringify(Object.fromEntries(titles))}`,
  ).toEqual(TABS.filter((tab) => tab !== "Search"));
  expect(
    new Set(titles.values()).size,
    `panel titles at ${JSON.stringify(Object.fromEntries(titles))}`,
  ).toBe(1);

  await page.goto("/schedule/course/CMSC330?demo=1");
  // A cold page in CI takes longer than the default 5s to load its data.
  await expect(page.getByTestId("sections")).toBeVisible({ timeout: 20_000 });
  // A course's details: Sections, then Grades under its rule.
  await expect(
    page.getByRole("heading", { name: "Grades", exact: true }),
  ).toBeVisible();
  for (const problem of await ruleProblems(page))
    found.push(`CMSC330: ${problem}`);

  expect(found).toEqual([]);
});

test("Plan's Progress draws one rule between its sections and none inside one", {
  tag: "@critical",
}, async ({ page, isMobile }) => {
  test.skip(isMobile, "the sidebar's panels at 1440");
  await page.goto("/plan");
  await page.getByLabel("I started at UMD in").click();
  await page.getByRole("option", { name: "Fall 2025" }).click();
  await page
    .getByRole("button", { name: "Start from a sample", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Computer Science", exact: true })
    .click();
  await page.getByRole("button", { name: "Use this sample" }).click();
  const genEds = page.getByRole("region", { name: "GenEds", exact: true });
  await expect(genEds).toBeVisible();
  await expect(
    page
      .getByRole("region", { name: "Credits", exact: true })
      .locator("[data-figure]"),
  ).toHaveCount(3);
  expect(await ruleProblems(page)).toEqual([]);
  // Plan's panels put their titles on one line: Progress (no status
  // line), Search and Problems (one) alike.
  const titles = new Map<string, number | null>();
  titles.set("Progress", await titleY(page));
  for (const tool of ["Search", "Problems", "Progress"]) {
    await page
      .getByRole("navigation", { name: "Plan views" })
      .getByRole("button", { name: new RegExp(`^${tool}\\b`) })
      .click();
    await expect(
      page.locator("[data-panel-header] h2", { hasText: tool }),
    ).toBeVisible();
    titles.set(`${tool} after`, await titleY(page));
  }
  const ys = [...new Set(titles.values())];
  expect(
    ys.length === 1 && ys[0] !== null,
    `panel titles at ${JSON.stringify(Object.fromEntries(titles))}`,
  ).toBe(true);
  // The GenEd rows keep one pitch, the unlabelled groups (I-Series,
  // Diversity) too: no space stands in for a label or a rule.
  const tops = await genEds
    .locator("li")
    .evaluateAll((rows) => rows.map((r) => r.getBoundingClientRect().top));
  const pitches = new Set<number>();
  const groups = await genEds.locator("section").evaluateAll((sections) =>
    sections.map((s) => ({
      labelled: s.querySelector("[data-glide-skip]") !== null,
      rows: s.querySelectorAll("li").length,
    })),
  );
  let i = 0;
  for (const group of groups) {
    // A row after a group's label is a label further down: skip it.
    for (let r = 0; r < group.rows; r++, i++)
      if (i > 0 && (r > 0 || !group.labelled))
        pitches.add(Math.round((tops[i] ?? 0) - (tops[i - 1] ?? 0)));
  }
  expect([...pitches]).toHaveLength(1);
});
