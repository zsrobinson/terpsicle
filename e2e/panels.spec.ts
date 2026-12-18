import { expect, type Page, test } from "@playwright/test";
import { openScheduleTool, raiseDrawer } from "./sidebar";
import { signInNewUser } from "./test-user";

// The sidebar's panels (docs/RULES.md): space separates sections, never a
// line, and every panel's header is one line, its status after its title, so
// switching tools or products never moves it. This walks the scheduler's tabs, a
// course's details and Plan's Progress at 1440.

test.use({ viewport: { width: 1440, height: 900 } });

const TABS = ["Courses", "Search", "Generate", "Problems", "Register"];

/**
 * The lines drawn across a visible panel's body: a section label's own, and
 * a full-width horizontal border on anything in it.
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
      for (const label of labels) {
        const rule = getComputedStyle(label, "::before");
        const drawn =
          rule.content !== "none" &&
          rule.height === "1px" &&
          rule.backgroundColor !== "rgba(0, 0, 0, 0)";
        if (drawn) out.push(`"${words(label)}" draws a rule`);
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
              `a ${side.toLowerCase()} rule across the panel: ${el.tagName.toLowerCase()} "${words(el)}"`,
            );
        }
      }
    }
    return out;
  });
}

/**
 * The y of the title of the panel header at the top of the sidebar, to the
 * half pixel: one for every tab, with a status after it or none.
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

test("the scheduler's panels draw no rule between sections, and put their titles on one line", {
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
    // With facts after it (Courses) or without (Generate).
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
  // A course's details: Sections, then Grades.
  await expect(
    page.getByRole("heading", { name: "Grades", exact: true }),
  ).toBeVisible();
  for (const problem of await ruleProblems(page))
    found.push(`CMSC330: ${problem}`);

  expect(found).toEqual([]);
});

test("Plan's panels draw no rule between sections, and put their titles on one line", {
  tag: "@critical",
}, async ({ page, isMobile }) => {
  test.skip(isMobile, "the sidebar's panels at 1440");
  await page.goto("/plan");
  await page.getByLabel("I started at UMD in").click();
  await page.getByRole("option", { name: "Fall 2025" }).click();
  await page.goto("/plan?demo=1");
  const genEds = page.getByRole("region", { name: "GenEds", exact: true });
  await expect(genEds).toBeVisible();
  await expect(
    page
      .getByRole("region", { name: "Credits", exact: true })
      .locator("[data-figure]"),
  ).toHaveCount(3);
  expect(await ruleProblems(page)).toEqual([]);
  // Progress (no status), Search and Problems (one) alike.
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
  // Every group of GenEds has its label, and the rows under each keep one
  // pitch: no space stands in for a rule.
  const groups = await genEds.locator("section").evaluateAll((sections) =>
    sections.map((s) => ({
      labelled: s.querySelector("[data-section-header]") !== null,
      tops: [...s.querySelectorAll("li")].map(
        (li) => li.getBoundingClientRect().top,
      ),
    })),
  );
  expect(groups.map((g) => g.labelled)).toEqual(groups.map(() => true));
  const pitches = new Set(
    groups.flatMap(({ tops }) =>
      tops.slice(1).map((top, i) => Math.round(top - (tops[i] ?? 0))),
    ),
  );
  expect([...pitches]).toHaveLength(1);
});

/**
 * Every panel header on screen: its title, how far the title's centre is from
 * its own header's top, from the window's, and from each control beside it.
 */
function headerLines(page: Page) {
  return page.evaluate(() => {
    const middle = (el: Element) => {
      const r = el.getBoundingClientRect();
      return r.top + r.height / 2;
    };
    return [
      ...document.querySelectorAll<HTMLElement>("[data-panel-header]"),
    ].flatMap((header) => {
      const title = header.querySelector("h2");
      if (!title || header.closest("[inert]") || !title.checkVisibility())
        return [];
      if (header.getBoundingClientRect().height === 0) return [];
      return [
        {
          title: title.innerText.split("\n")[0] ?? "",
          y: middle(title),
          into: middle(title) - header.getBoundingClientRect().top,
          off: [...header.querySelectorAll("button, a[href]")]
            .filter((el) => el.checkVisibility())
            .map((el) => Math.abs(middle(el) - middle(title))),
        },
      ];
    });
  });
}

test("a panel's header is one line, the same in every product", async ({
  page,
  isMobile,
}) => {
  // Pages loaded in a loop: three times one journey's budget.
  test.slow();
  if (isMobile) await page.setViewportSize({ width: 390, height: 844 });
  const seen: (Awaited<ReturnType<typeof headerLines>>[number] & {
    where: string;
  })[] = [];
  const look = async (where: string, title: string | RegExp) => {
    await expect(
      page
        .locator("[data-panel-header] h2")
        .filter({ hasText: title, visible: true }),
    ).toBeVisible({ timeout: 20_000 });
    for (const line of await headerLines(page)) seen.push({ where, ...line });
  };
  const raised = async () => {
    if (isMobile) await raiseDrawer(page);
  };

  await page.goto("/schedule?demo=1");
  await raised();
  for (const [tool, title] of [
    ["Courses", /^Schedule A/],
    ["Generate", "Generate"],
    ["Problems", "Problems"],
    ["Register", "Register"],
  ] as const) {
    await openScheduleTool(page, isMobile, tool);
    await look(`Schedule, ${tool}`, title);
  }
  // Generate's results: a Back before the title, its status after it.
  await openScheduleTool(page, isMobile, "Generate");
  await page
    .getByRole("button", { name: "Generate schedules", exact: true })
    .filter({ visible: true })
    .click();
  await look("Schedule, results", /^\d+ schedules?$/);

  await signInNewUser(page, "/todo");
  if (!isMobile) await look("Todo", "Your tasks");
  await page.goto("/chat/CMSC351/everyone");
  await look("Chat", "Everyone");
  await page.goto("/plan");
  await page.getByLabel("I started at UMD in").click();
  await page.getByRole("option", { name: "Fall 2025" }).click();
  await page.goto("/plan/problems?demo=1");
  await raised();
  await look("Plan, Problems", "Problems");

  const at = JSON.stringify(seen, null, 1);
  expect(
    seen.filter((line) => line.off.some((off) => off > 1)),
    at,
  ).toEqual([]);
  // One place in the header everywhere, so one y on a desktop, where every
  // panel starts under the bar.
  for (const line of seen)
    expect(Math.abs(line.into - 23.5), at).toBeLessThanOrEqual(1);
  if (!isMobile)
    expect(
      Math.max(...seen.map((l) => l.y)) - Math.min(...seen.map((l) => l.y)),
      at,
    ).toBeLessThanOrEqual(1);
});
