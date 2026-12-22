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
    // Search's is for screen readers: its field is the header.
    if (!title || title.getBoundingClientRect().height <= 1) return null;
    return Math.round(title.getBoundingClientRect().y * 2) / 2;
  });
}

/**
 * The y of the hairline under the header of the panel on show; on a phone,
 * in its drawer, which Search raises further.
 */
function headerRuleY(page: Page): Promise<number | null> {
  return page.evaluate(() => {
    // On a phone the tool strip owns the rule. Search adds its field below.
    const strip = document.querySelector("[data-tool-strip]");
    const header =
      strip?.parentElement ??
      [
        ...document.querySelectorAll(
          "[data-workbench-panel] [data-panel-header]",
        ),
      ].find(
        (el) =>
          el.getBoundingClientRect().height > 0 &&
          el.checkVisibility({
            visibilityProperty: true,
            opacityProperty: true,
          }) &&
          !el.closest("[inert]"),
      );
    if (!header) return null;
    const top =
      header.closest("[data-workbench-drawer]")?.getBoundingClientRect().top ??
      0;
    return Math.round((header.getBoundingClientRect().bottom - top) * 2) / 2;
  });
}

test("the hairline under a panel's header stays put from tool to tool, Search's too", async ({
  page,
  isMobile,
}) => {
  // Pages loaded in a loop: three times one journey's budget.
  test.slow();
  if (isMobile) await page.setViewportSize({ width: 390, height: 844 });
  const walk = async (
    path: string,
    open: (tool: string) => Promise<void>,
    tools: readonly string[],
  ): Promise<void> => {
    await page.goto(path);
    const bands = new Map<string, number | null>();
    if (isMobile) await raiseDrawer(page);
    for (const tool of tools) {
      await open(tool);
      await expect(
        page
          .locator(
            isMobile ? "[data-drawer-panel] h2" : "[data-panel-header] h2",
          )
          .filter({ hasText: tool === "Courses" ? /^Schedule A/ : tool })
          .first(),
      ).toBeAttached({ timeout: 20_000 });
      if (isMobile)
        await expect(
          page.locator(
            "[data-tool-strip] [aria-pressed=true] [data-tab-label]",
          ),
        ).toHaveText(tool);
      // The drawer comes to rest.
      await page.waitForTimeout(500);
      bands.set(tool, await headerRuleY(page));
    }
    const at = JSON.stringify(Object.fromEntries(bands));
    expect([...bands.values()], at).not.toContain(null);
    expect(new Set(bands.values()).size, `${path}: ${at}`).toBe(1);
    // One field in the header, 48px with its rule, and nothing else of it.
    // The walk ends on Search.
    const field = page
      .locator("[data-panel-header=search]")
      .filter({ visible: true });
    await expect(field).toHaveCount(1);
    expect((await field.boundingBox())?.height).toBe(48);
  };
  await walk(
    "/schedule?demo=1",
    (tool) => openScheduleTool(page, isMobile, tool),
    ["Courses", "Search", "Problems", "Search"],
  );
  await page.goto("/plan");
  await page.getByLabel("I started at UMD in").click();
  await page.getByRole("option", { name: "Fall 2025" }).click();
  await walk(
    "/plan?demo=1",
    async (tool) => {
      const button = page
        .getByRole("navigation", { name: "Plan views" })
        .getByRole("button", { name: new RegExp(`^${tool}\\b`) });
      // The open tool's own button shuts the sidebar.
      if ((await button.getAttribute("aria-pressed")) !== "true")
        await button.click();
    },
    ["Progress", "Search", "Problems", "Search"],
  );
});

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
  // Progress (no status) and Problems (one) alike. Search's header is its
  // field: no title on screen to line up, in the same band.
  const titles = new Map<string, number | null>();
  const bands = new Map<string, number | null>();
  titles.set("Progress", await titleY(page));
  bands.set("Progress", await headerRuleY(page));
  for (const tool of ["Search", "Problems", "Progress"]) {
    await page
      .getByRole("navigation", { name: "Plan views" })
      .getByRole("button", { name: new RegExp(`^${tool}\\b`) })
      .click();
    await expect(
      page.locator("[data-panel-header] h2", { hasText: tool }),
    ).toBeVisible();
    bands.set(tool, await headerRuleY(page));
    if (tool !== "Search") titles.set(`${tool} after`, await titleY(page));
  }
  expect(
    new Set(bands.values()).size,
    `header rules at ${JSON.stringify(Object.fromEntries(bands))}`,
  ).toBe(1);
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
      ...document.querySelectorAll<HTMLElement>(
        "[data-panel-header], [data-tool-strip]",
      ),
    ].flatMap((header) => {
      const title = header.querySelector<HTMLElement>(
        "h2, [aria-pressed=true] [data-tab-label]",
      );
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
  const look = async (where: string, title: string | RegExp, tool = false) => {
    await expect(
      page
        .locator(
          isMobile && tool
            ? "[data-tool-strip] [aria-pressed=true] [data-tab-label]"
            : "[data-panel-header] h2",
        )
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
    await look(`Schedule, ${tool}`, isMobile ? tool : title, true);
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
  await look("Plan, Problems", "Problems", true);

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

/** What a person sees of Courses' header: its name, and which facts are whole. */
function coursesHeader(page: Page) {
  return page
    .locator("[data-panel-header]")
    .filter({ has: page.getByRole("button", { name: /^Actions for / }) })
    .filter({ visible: true })
    .evaluate((header) => {
      const clip = (el: Element) => {
        // The box left of it once everything that hides overflow has cut it.
        let { left, right, top, bottom } = el.getBoundingClientRect();
        for (let up = el.parentElement; up; up = up.parentElement) {
          if (getComputedStyle(up).overflowX === "visible") continue;
          const box = up.getBoundingClientRect();
          left = Math.max(left, box.left);
          right = Math.min(right, box.right);
          top = Math.max(top, box.top);
          bottom = Math.min(bottom, box.bottom);
        }
        return { width: right - left, height: bottom - top };
      };
      const whole = (words: RegExp) => {
        const el = [
          ...header.querySelectorAll("[data-header-facts] > span"),
        ].find((span) => words.test(span.textContent ?? ""));
        if (!el) return false;
        const { width, height } = el.getBoundingClientRect();
        const shown = clip(el);
        return shown.width > width - 1 && shown.height > height / 2;
      };
      const name = header.querySelector<HTMLElement>("h2 .truncate");
      return {
        credits: whole(/credits$/),
        count: whole(/courses$/),
        name: name?.clientWidth ?? 0,
        cut: name !== null && name.scrollWidth > name.clientWidth,
      };
    });
}

test("Courses keeps the credits whole as the schedule name grows", async ({
  page,
  isMobile,
}) => {
  // One load: the window is resized between cases.
  const height = isMobile ? 844 : 900;
  if (isMobile) await page.setViewportSize({ width: 390, height });
  await page.goto("/schedule/courses?demo=1");
  if (isMobile) await raiseDrawer(page);
  const actions = page
    .getByRole("button", { name: "Actions for Schedule A", exact: true })
    .filter({ visible: true })
    .last();
  // On a phone the schedule's name stays in the bar. The first row
  // below the strip has both counts and the schedule's actions.
  const phoneFacts = async (name: string, cut: boolean) => {
    const facts = page.locator("[data-panel-facts]").filter({
      has: page.getByRole("button", {
        name: `Actions for ${name}`,
        exact: true,
      }),
    });
    await expect(facts).toBeInViewport({ ratio: 1 });
    await expect(facts).toContainText(/16 credits.*5 courses/);
    await expect
      .poll(() =>
        facts.evaluate((el) => {
          const counts = el.firstElementChild;
          return counts && counts.scrollWidth <= counts.clientWidth;
        }),
      )
      .toBe(true);
    const label = page.getByRole("banner").locator("[data-plan-name]");
    await expect(label).toHaveText(name);
    await expect(label).toBeInViewport({ ratio: 1 });
    await expect
      .poll(() => label.evaluate((el) => el.scrollWidth > el.clientWidth))
      .toBe(cut);
  };
  if (isMobile) {
    await phoneFacts("Schedule A", false);
  } else {
    await expect(
      page.locator("[data-header-facts=kept]").filter({ visible: true }),
    ).toHaveText("16 credits", { timeout: 20_000 });
    const short = { credits: true, cut: false };
    await page.setViewportSize({ width: 1000, height });
    await expect
      .poll(() => coursesHeader(page))
      .toMatchObject({ ...short, count: false });
    await page.setViewportSize({ width: 1440, height });
    await expect
      .poll(() => coursesHeader(page))
      .toMatchObject({ ...short, count: true });
  }

  await actions.click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  const field = page.getByRole("textbox", { name: "Schedule name" });
  const longName = "Spring with the hard math sequence";
  await field.fill(longName);
  await field.press("Enter");
  if (isMobile) {
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height });
      await phoneFacts(longName, true);
    }
    return;
  }
  for (const width of [1440, 1024, 1000]) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(() => coursesHeader(page), `the long name at ${width}px`)
      .toMatchObject({ credits: true, count: false, cut: true });
    // About 8 characters and an ellipsis, at the least.
    expect((await coursesHeader(page)).name).toBeGreaterThanOrEqual(72);
  }
  // Cut short, it says the rest in its tooltip.
  await page.locator("[data-panel-header] h2 .truncate").first().hover();
  await expect(
    page.getByRole("tooltip", { name: "Spring with the hard math sequence" }),
  ).toBeVisible();
});

test("a section header gives up its count first, then its title, never its action", {
  tag: "@critical",
}, async ({ page, isMobile }) => {
  test.skip(isMobile, "the sidebar's narrowest, sized by its handle");
  // CMSC131 has all three: a title, "N of M fit", and "Only fits".
  await page.goto("/schedule/course/CMSC131?demo=1");
  const sections = page.getByTestId("sections");
  const action = sections.getByRole("button", { name: "Only fits" });
  await expect(action).toBeVisible({ timeout: 20_000 });
  const handle = page.getByRole("separator", { name: "Sidebar width" });
  await handle.focus();
  await page.keyboard.press("Home");
  const header = sections.locator("[data-section-header]").first();
  await expect
    .poll(async () => Math.round((await header.boundingBox())?.width ?? 0))
    .toBeLessThanOrEqual(320);
  const title = header.getByRole("heading", { name: "Sections" });
  const count = header.getByText(/^\d+ of \d+ fit$/);
  const cut = (what: typeof title) =>
    what.evaluate((el) => el.scrollWidth - el.clientWidth);
  /** How far the action ends inside the header, and its own words cut. */
  const actionFits = async () => {
    const [a, h] = [await action.boundingBox(), await header.boundingBox()];
    if (!a || !h) throw new Error("nothing to measure");
    expect(a.x + a.width).toBeLessThanOrEqual(h.x + h.width);
    expect(await cut(action)).toBeLessThanOrEqual(0);
  };
  // The sidebar's narrowest: everything whole.
  expect(await cut(title)).toBeLessThanOrEqual(0);
  expect(await cut(count)).toBeLessThanOrEqual(0);
  await actionFits();
  // Narrower than any panel is, as a longer count would be.
  const narrow = async (by: number) => {
    await header.evaluate((el, by) => {
      el.style.width = "";
      el.style.width = `${el.getBoundingClientRect().width - by}px`;
    }, by);
  };
  const spare = await header.evaluate((el) => {
    const [, words] = el.firstElementChild?.children ?? [];
    const room = el.firstElementChild?.getBoundingClientRect().right ?? 0;
    return room - (words?.getBoundingClientRect().right ?? 0);
  });
  await narrow(Math.ceil(spare) + 24);
  expect(await cut(count)).toBeGreaterThan(0);
  expect(await cut(title)).toBeLessThanOrEqual(0);
  await actionFits();
  // Cut, its words are in a tooltip.
  const words = (await count.textContent()) ?? "";
  await count.hover();
  await expect(page.getByRole("tooltip")).toHaveText(words);
  await page.mouse.move(700, 600);
  const counted = (await count.boundingBox())?.width ?? 0;
  await narrow(Math.ceil(spare) + 24 + Math.ceil(counted) + 24);
  expect(await cut(title)).toBeGreaterThan(0);
  await actionFits();
});
