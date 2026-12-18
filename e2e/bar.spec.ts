import { expect, type Page, test } from "@playwright/test";
import { signInNewUser } from "./test-user";

// The top bar (docs/RULES.md §2; docs/decisions.md, "The top bar has one
// form per width"): everything in it fits on one line at every width, a
// product's name opens on hover without moving anything, the frame is the
// same on every product, and the open schedule is always named, with its
// actions beside it.

/** A page's first load: a cold dev server in CI is slower than 5s. */
const LOAD = 20_000;

const bar = (page: Page) => page.locator('[data-slot="app-bar"]');
const strip = (page: Page) =>
  bar(page).getByRole("navigation", { name: "Schedules" });
const products = (page: Page) =>
  bar(page).getByRole("navigation", { name: "Products" });

/** The scheduler's demo, its schedules' tabs drawn, the pointer off the bar. */
async function demo(page: Page, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto("/schedule?demo=1");
  await expect(
    bar(page).getByRole("button", { name: /problems?$/ }),
  ).toBeVisible({ timeout: LOAD });
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(width / 2, 600);
}

/** Adds copies of the open schedule until there are `count`. */
async function schedules(page: Page, count: number) {
  for (let i = 2; i < count; i++) {
    await strip(page)
      .getByRole("button", { name: / options$/ })
      .click();
    await page.getByRole("menuitem", { name: "Duplicate" }).click();
    await expect(page.getByRole("menu")).toHaveCount(0);
  }
}

/**
 * What's wrong with the bar as drawn: controls that overlap, run out of it,
 * sit off its center line, or aren't the bar's one 28px height.
 */
const faults = (page: Page) =>
  page.evaluate(() => {
    const bar = document.querySelector('[data-slot="app-bar"]');
    if (!bar) return ["no bar"];
    const edge = bar.getBoundingClientRect();
    const name = (el: Element) =>
      (el.getAttribute("aria-label") ?? el.textContent ?? el.tagName)
        .trim()
        .slice(0, 30);
    const drawn = [...bar.querySelectorAll<HTMLElement>("a[href], button")]
      .filter((el) => el.checkVisibility({ visibilityProperty: true }))
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 1 && r.height > 1)
      .sort((a, b) => a.r.left - b.r.left);
    const out: string[] = [];
    drawn.forEach(({ el, r }, i) => {
      if (r.left < edge.left - 0.5 || r.right > edge.right + 0.5)
        out.push(`${name(el)} runs out of the bar`);
      if (Math.abs(r.height - 28) > 0.5)
        out.push(`${name(el)} is ${r.height}px tall`);
      const off = r.top + r.height / 2 - (edge.top + 24);
      if (Math.abs(off) > 0.5) out.push(`${name(el)} is ${off}px off center`);
      const next = drawn[i + 1];
      if (next && !el.contains(next.el) && next.r.left < r.right - 0.5)
        out.push(`${name(el)} is under ${name(next.el)}`);
    });
    if (document.documentElement.scrollWidth > window.innerWidth)
      out.push("the page scrolls sideways");
    return out;
  });

/** The open schedule's name, wherever the bar says it. */
const openName = (page: Page) =>
  strip(page)
    .locator("button[aria-current=true]")
    .first()
    .evaluate((el) => el.getAttribute("aria-label") ?? el.textContent ?? "");

test.describe("on a desktop", { tag: "@critical" }, () => {
  test.skip(({ isMobile }) => isMobile, "the desktop's bar");

  test("fits on one line with two schedules and with seven, at every width", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await demo(page, 1440);
    for (const count of [2, 7]) {
      await schedules(page, count);
      for (const width of [1920, 1440, 1280, 1279, 1024, 1023, 768]) {
        await page.setViewportSize({ width, height: 900 });
        await page.mouse.move(width / 2, 600);
        await expect
          .poll(() => faults(page), { message: `${count} at ${width}px` })
          .toEqual([]);
        if (width < 1024) continue;
        // Every schedule has a tab, or a count in "N more"; the open one is
        // named, and its actions are right there.
        await expect
          .poll(() =>
            strip(page).evaluate((nav) => {
              const more = nav.querySelector("[aria-label*=' more schedule']");
              return (
                nav.querySelectorAll("li[data-plan-id]").length +
                Number.parseInt(more?.getAttribute("aria-label") ?? "0", 10)
              );
            }),
          )
          .toBe(count);
        const options = strip(page).getByRole("button", { name: / options$/ });
        const open = (await options.getAttribute("aria-label")) ?? "";
        expect(await openName(page), `${count} at ${width}px`).toContain(
          open.replace(/ options$/, ""),
        );
      }
      await page.setViewportSize({ width: 1440, height: 900 });
    }
  });

  test("a product's name opens on hover, and nothing in the bar moves", async ({
    page,
  }) => {
    await demo(page, 1440);
    const boxes = () =>
      bar(page).evaluate((el) =>
        [
          ...el.querySelectorAll<HTMLElement>(
            "[data-product-tab], [data-term-slot], nav[aria-label=Schedules], [data-bar-end]",
          ),
        ].map((part) => Math.round(part.getBoundingClientRect().left)),
      );
    const rest = await boxes();
    for (const id of ["reviews", "chat", "plan", "todo"]) {
      const tab = products(page).locator(`[data-product-tab=${id}]`);
      // A name open to its left stays, so the tab the pointer reaches is
      // where it was when its own name has opened.
      const before = await tab.boundingBox();
      await tab.hover();
      const name = tab.getByText(new RegExp(`^${id}$`, "i"));
      await expect
        .poll(() => name.evaluate((el) => el.getBoundingClientRect().width))
        .toBeGreaterThan(20);
      await page.waitForTimeout(250);
      expect((await tab.boundingBox())?.x, id).toBeCloseTo(before?.x ?? 0, 0);
      // Nor does anything after the products.
      expect((await boxes()).slice(5), id).toEqual(rest.slice(5));
    }
    await page.mouse.move(700, 600);
    await expect.poll(boxes).toEqual(rest);
  });

  test("the products and the account cluster sit in one place on every page", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1280, height: 900 });
    await signInNewUser(page, "/schedule");
    const ends = () =>
      page.evaluate(() => {
        const left = (selector: string) =>
          Math.round(
            document.querySelector(selector)?.getBoundingClientRect().left ??
              -1,
          );
        return {
          home: left('[data-slot="app-bar"] a[aria-label="Terpsicle"]'),
          products: left("[data-product-tabs]"),
          account: left('[data-slot="app-bar"] button[aria-label^="Account"]'),
        };
      });
    const at = await ends();
    expect(at.products).toBeGreaterThan(0);
    expect(at.account).toBeGreaterThan(0);
    for (const path of ["/reviews", "/chat", "/plan", "/todo", "/settings"]) {
      await page.goto(path);
      await expect(products(page)).toBeVisible({ timeout: LOAD });
      await expect.poll(ends, { message: path }).toEqual(at);
      expect(await faults(page), path).toEqual([]);
    }
  });

  test("the ⋯ acts on the open schedule, and a tab's right click offers the same", async ({
    page,
  }) => {
    await demo(page, 1440);
    const items = async () => {
      await expect(
        page.getByRole("menuitem", { name: /^Rename/ }),
      ).toBeVisible();
      const names = await page.getByRole("menuitem").allInnerTexts();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("menu")).toHaveCount(0);
      return names;
    };
    const a = strip(page).getByRole("button", {
      name: "Schedule A",
      exact: true,
    });
    await strip(page)
      .getByRole("button", { name: "Schedule A options" })
      .click();
    const fromMenu = await items();
    await a.click({ button: "right" });
    expect(await items()).toEqual(fromMenu);
    // A right click on a tab that isn't open acts on that tab, in place.
    const b = strip(page).getByRole("button", {
      name: "Schedule B",
      exact: true,
    });
    await b.click({ button: "right" });
    await page.getByRole("menuitem", { name: /^Rename/ }).click();
    const field = bar(page).getByRole("textbox", { name: "Schedule name" });
    await expect(field).toHaveValue("Schedule B");
    await field.fill("Plan Z");
    await field.press("Enter");
    await expect(
      strip(page).getByRole("button", { name: "Plan Z", exact: true }),
    ).toBeVisible();
    await expect(a).toHaveAttribute("aria-current", "true");
  });

  test("a schedule opened from “N more” is named there, checked in its menu, and renamed in place", async ({
    page,
  }) => {
    await demo(page, 1440);
    await schedules(page, 7);
    await page.setViewportSize({ width: 1024, height: 900 });
    const more = strip(page).getByRole("button", {
      name: /^\d+ more schedules?/,
    });
    await more.click();
    const last = page.getByRole("menuitemradio").last();
    const name = (await last.innerText()).trim();
    await last.click();
    await expect(more).toHaveAccessibleName(/, .+ open$/);
    await expect(more).toHaveAttribute("aria-current", "true");
    await more.click();
    await expect(
      page.getByRole("menuitemradio", { checked: true }),
    ).toContainText(name);
    await page.keyboard.press("Escape");
    await strip(page)
      .getByRole("button", { name: / options$/ })
      .click();
    await page.getByRole("menuitem", { name: /^Rename/ }).click();
    const field = bar(page).getByRole("textbox", { name: "Schedule name" });
    await expect(field).toBeFocused();
    await field.fill("Plan Q");
    await field.press("Enter");
    await expect(field).toHaveCount(0);
    await expect.poll(() => openName(page)).toContain("Plan Q");
  });

  test("the panel's header rule lines up with the calendar's", async ({
    page,
  }) => {
    // Pages loaded in a loop: three times one journey's budget.
    test.slow();
    await demo(page, 1440);
    const rules = () =>
      page.evaluate(() => {
        const header = [
          ...document.querySelectorAll<HTMLElement>(
            "aside [data-panel-header]",
          ),
        ].find((el) => el.checkVisibility() && el.offsetHeight > 0);
        const days = document.querySelector<HTMLElement>(
          "[data-calendar-scroll] > [aria-hidden=true].sticky",
        );
        return [header, days].map((el) => el?.getBoundingClientRect().bottom);
      });
    for (const path of [null, "/schedule/course/CMSC351?demo=1"]) {
      if (path) await page.goto(path);
      await expect
        .poll(async () => {
          const [panel, calendar] = await rules();
          return panel !== undefined && panel === calendar;
        })
        .toBe(true);
    }
  });
});

test("a 320px phone's bar names its schedule beside the problem count", {
  tag: "@phone",
}, async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/schedule?demo=1");
  await expect(
    bar(page).getByRole("button", { name: /problems?$/ }),
  ).toBeVisible({ timeout: LOAD });
  await page.evaluate(() => document.fonts.ready);
  await expect(
    bar(page).locator("[data-plan-name]").filter({ visible: true }),
  ).toHaveText("Schedule A");
});
