import { expect, type Page, type Route, test } from "@playwright/test";
import { encodeShare } from "../src/core/share";
import { signInContext, signInNewUser } from "./test-user";
import { haveTextFace } from "./text-face";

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

/** A shared link of two sections, Spring 2027. */
const SHARED = `/schedule?plan=${encodeShare({
  v: 1,
  termId: "202701",
  sections: ["GEOL204-0101", "CMSC351-0101"],
})}`;

/** Renames the open schedule from its ⋯. */
async function rename(page: Page, name: string) {
  await strip(page)
    .getByRole("button", { name: / options$/ })
    .click();
  await page.getByRole("menuitem", { name: /^Rename/ }).click();
  const field = bar(page).getByRole("textbox", { name: "Schedule name" });
  await field.fill(name);
  await field.press("Enter");
  await expect(field).toHaveCount(0);
}

/** How far the product tabs reach over the page's context: 0 or less, clear. */
const overContext = (page: Page) =>
  bar(page).evaluate((el) => {
    const right = (tab: Element) => tab.getBoundingClientRect().right;
    const context = el.querySelector("[data-bar-context]");
    return (
      Math.max(...[...el.querySelectorAll("[data-product-tab]")].map(right)) -
      (context?.getBoundingClientRect().left ?? 0)
    );
  });

/**
 * From Schedule, clicks a product's tab and leaves the pointer on the spot:
 * the bar comes to rest with nothing over the product's context.
 */
async function pickAndHoldStill(page: Page, id: "todo" | "chat") {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInNewUser(page, "/schedule");
  const tab = products(page).locator(`[data-product-tab=${id}]`);
  await tab.hover();
  await expect.poll(() => overContext(page)).toBeGreaterThan(20);
  await tab.click();
  await expect(bar(page)).toHaveAttribute("data-bar", id, { timeout: LOAD });
  await expect(bar(page).locator("[data-bar-context]")).toHaveText(/\w/, {
    useInnerText: true,
  });
  // At rest, not on its way past.
  await expect
    .poll(() =>
      bar(page).evaluate((el) => el.getAnimations({ subtree: true }).length),
    )
    .toBe(0);
  expect(await overContext(page)).toBeLessThanOrEqual(0);
}

const LONG_NAME = "Engineering heavy option";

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
        // The way in keeps its words; schedules go into "N more" first.
        const signIn = bar(page).getByRole("link", { name: "Sign in" });
        expect(
          (await signIn.boundingBox())?.width ?? 0,
          `Sign in at ${width}px`,
        ).toBeGreaterThan(44);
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
    const lefts = (selector: string) =>
      bar(page).evaluate(
        (el, parts) =>
          [...el.querySelectorAll<HTMLElement>(parts)].map(
            (part) => part.getBoundingClientRect().left,
          ),
        selector,
      );
    const tabs = () => lefts("[data-product-tab]");
    // The divider, the context's two parts and the bar's end.
    const others = () =>
      lefts(
        "[data-bar-divider], [data-term-slot], nav[aria-label=Schedules], [data-bar-end]",
      );
    const tabsAtRest = await tabs();
    const rest = await others();
    expect(rest.length).toBeGreaterThanOrEqual(4);
    const picker = page.locator("[data-term-slot] button");
    const pickerAtRest = await picker.boundingBox();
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
      // The name is what a tooltip would say, so there's none.
      await page.waitForTimeout(600);
      await expect(page.getByRole("tooltip")).toHaveCount(0);
      // Nor does anything after the products.
      expect(await others(), id).toEqual(rest);
    }
    await page.mouse.move(700, 600);
    await expect.poll(tabs).toEqual(tabsAtRest);
    expect(await others()).toEqual(rest);

    // From the tabs to the term picker's uncovered end: it's where it was,
    // from the moment the pointer sets off until the names have closed.
    await products(page).locator("[data-product-tab=reviews]").hover();
    await expect.poll(tabs).not.toEqual(tabsAtRest);
    await page.waitForTimeout(250);
    const end = pickerAtRest ?? { x: 0, y: 0, width: 0, height: 0 };
    await page.mouse.move(end.x + end.width - 8, end.y + end.height / 2);
    expect(await picker.boundingBox()).toEqual(pickerAtRest);
    await expect.poll(tabs).toEqual(tabsAtRest);
    expect(await picker.boundingBox()).toEqual(pickerAtRest);
    // And it's the picker the pointer landed on.
    expect(await picker.evaluate((el) => el.matches(":hover"))).toBe(true);
  });

  test("picking Todo clears its context with the pointer still on the spot", async ({
    page,
  }) => {
    await pickAndHoldStill(page, "todo");
    const context = bar(page).locator("[data-bar-context]");
    const week = await context.innerText();
    // "Back a week" is under the pointer by now. The second click of a double
    // click isn't for it, and the next one is: one week back, not two.
    for (const clickCount of [2, 1]) {
      await page.mouse.down({ clickCount });
      await page.mouse.up({ clickCount });
    }
    await expect(context).not.toHaveText(week, { useInnerText: true });
    await context.getByRole("link", { name: "Ahead a week" }).click();
    await expect(context).toHaveText(week, { useInnerText: true });
  });

  test("picking Chat clears its context, and names open again once the pointer moves", async ({
    page,
  }) => {
    await pickAndHoldStill(page, "chat");
    await products(page).locator("[data-product-tab=reviews]").hover();
    await expect.poll(() => overContext(page)).toBeGreaterThan(20);
  });

  test("the keyboard opens a product's name too, and leaving closes it", async ({
    page,
  }) => {
    await demo(page, 1440);
    const width = (id: string) =>
      products(page)
        .locator(`[data-product-tab=${id}] [data-tab-name]`)
        .evaluate((el) => el.getBoundingClientRect().width);
    await products(page).locator("[data-product-tab=schedule]").focus();
    expect(await width("reviews")).toBe(0);
    await page.keyboard.press("Tab");
    await expect(
      products(page).locator("[data-product-tab=reviews]"),
    ).toBeFocused();
    await expect.poll(() => width("reviews")).toBeGreaterThan(20);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect.poll(() => width("reviews")).toBe(0);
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
      // A divider stands between two things, never at the context's end.
      const orphans = await bar(page).evaluate((el) => {
        // The page's context is in a slot with no box of its own
        // (`contents`): what counts is what's drawn in it.
        const drawn = (part: Element): boolean =>
          getComputedStyle(part).display === "contents"
            ? [...part.children].some(drawn)
            : part.getBoundingClientRect().width > 1;
        return [...el.querySelectorAll<HTMLElement>("[data-bar-divider]")]
          .filter((divider) => divider.checkVisibility())
          .map((divider) => {
            let next = divider.nextElementSibling;
            while (next && !drawn(next)) next = next.nextElementSibling;
            return next;
          })
          .filter((next) => next === null);
      });
      expect(orphans, `${path}: a divider with nothing after it`).toEqual([]);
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
    // Gone, not just closing: until then a click only finishes closing it.
    await expect(page.getByRole("menu")).toHaveCount(0);
    await strip(page)
      .getByRole("button", { name: / options$/ })
      .click();
    await page.getByRole("menuitem", { name: /^Rename/ }).click();
    const field = bar(page).getByRole("textbox", { name: "Schedule name" });
    await expect(field).toBeFocused();
    await field.fill(LONG_NAME);
    await field.press("Enter");
    await expect(field).toHaveCount(0);
    await expect.poll(() => openName(page)).toContain(LONG_NAME);
    // The picker may cut it; its tooltip has it whole.
    await more.hover();
    await expect(page.getByRole("tooltip")).toContainText(LONG_NAME);
  });

  test("renaming a schedule shows its long name whole, from its start", async ({
    page,
  }) => {
    await demo(page, 1440);
    await page.setViewportSize({ width: 1024, height: 900 });
    await strip(page)
      .getByRole("button", { name: / options$/ })
      .click();
    await page.getByRole("menuitem", { name: /^Rename/ }).click();
    const field = bar(page).getByRole("textbox", { name: "Schedule name" });
    await expect(field).toBeFocused();
    await field.fill(LONG_NAME);
    expect(
      await field.evaluate((el) => [
        el.scrollLeft,
        el.scrollWidth - el.clientWidth,
      ]),
    ).toEqual([0, 0]);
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

  test("switching schedules moves nothing in the bar, one with no problems among them", async ({
    page,
  }) => {
    await demo(page, 1920);
    await strip(page).getByRole("button", { name: "New schedule" }).click();
    await page.getByRole("menuitem", { name: /^Empty schedule/ }).click();
    await expect(strip(page).locator("li")).toHaveCount(3);
    await rename(page, LONG_NAME);
    /** Where each tab and control sits; the save dot too, beside Share. */
    const places = () =>
      bar(page).evaluate((el) =>
        [
          ...el.querySelectorAll<HTMLElement>(
            "[data-term-slot], li[data-plan-id], [data-schedule-menu], [aria-label='New schedule'], [data-problems-slot], [data-save-dot], [data-share-button], [data-slot=account-cluster]",
          ),
        ]
          .filter((part) => part.checkVisibility())
          .map((part) => {
            const { left, width } = part.getBoundingClientRect();
            // Its place in the row, not its label: the menu's names the
            // open schedule.
            const what = part.dataset.planId ?? Object.keys(part.dataset)[0];
            return `${what ?? part.ariaLabel} ${Math.round(left)} ${Math.round(width)}`;
          }),
      );
    for (const width of [1920, 1680]) {
      await page.setViewportSize({ width, height: 900 });
      await page.mouse.move(width / 2, 600);
      const names = await strip(page)
        .locator("li[data-plan-id] button")
        .evaluateAll((els) =>
          els.map((el) => el.querySelector(".truncate")?.textContent ?? ""),
        );
      expect(names.length, `${width}px`).toBeGreaterThanOrEqual(2);
      let rest: string[] | null = null;
      for (const name of [...names, ...names]) {
        const tab = strip(page).getByRole("button", { name, exact: true });
        await tab.click();
        await expect(tab).toHaveAttribute("aria-current", "true");
        // The count says something for every schedule: a problem's number,
        // or a quiet "No problems" on the empty one.
        await expect(
          bar(page).locator("[data-problems-slot] button"),
        ).toHaveAccessibleName(
          name === LONG_NAME ? "No problems" : /^\d+ problems?/,
          { timeout: LOAD },
        );
        const now = await places();
        rest ??= now;
        expect(now, `${width}px, ${name} open`).toEqual(rest);
      }
    }
  });

  test("the save dot's next neighbour is Share, never a word", async ({
    page,
  }) => {
    // "14 problems ● 25 credits" read it as a bullet (docs/decisions.md,
    // "The save dot sits beside Share").
    await demo(page, 1440);
    for (const width of [1440, 1280, 1024]) {
      await page.setViewportSize({ width, height: 900 });
      const next = await bar(page).evaluate((el) => {
        const dot = [
          ...el.querySelectorAll<HTMLElement>("[data-save-dot]"),
        ].find((d) => d.checkVisibility());
        if (!dot) return "no save dot";
        const edge = dot.getBoundingClientRect().right;
        return [...el.querySelectorAll<HTMLElement>("a[href], button")]
          .filter(
            (c) =>
              c.checkVisibility() &&
              !c.contains(dot) &&
              c.getBoundingClientRect().left >= edge - 0.5,
          )
          .sort(
            (a, b) =>
              a.getBoundingClientRect().left - b.getBoundingClientRect().left,
          )[0]?.ariaLabel;
      });
      expect(next, `${width}px`).toMatch(/^Share/);
    }
  });

  test("the problem count comes whole, in one frame", async ({ page }) => {
    // Nothing animates on first paint (docs/RULES.md §10): its fill once
    // faded in after the bar.
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.addInitScript(() => {
      const seen: string[] = [];
      (window as unknown as { __count: string[] }).__count = seen;
      const tick = () => {
        const button = document.querySelector<HTMLElement>(
          "[data-slot=app-bar] [data-problems-slot] button",
        );
        if (button?.checkVisibility()) {
          let opacity = 1;
          for (let el: Element | null = button; el; el = el.parentElement)
            opacity *= Number(getComputedStyle(el).opacity);
          const look = `${getComputedStyle(button).backgroundColor} at ${opacity}`;
          if (seen.at(-1) !== look) seen.push(look);
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await page.goto("/schedule?demo=1");
    await expect(
      bar(page).locator("[data-problems-slot] button"),
    ).toHaveAccessibleName(/^\d+ problems?/, { timeout: LOAD });
    await page.waitForTimeout(1000);
    const seen = await page.evaluate(
      () => (window as unknown as { __count: string[] }).__count,
    );
    expect(seen, seen.join(", then ")).toHaveLength(1);
    expect(seen[0]).toMatch(/ at 1$/);
  });

  test("on a shared schedule, Save a copy and close take their own clicks", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const save = bar(page).getByRole("button", { name: "Save a copy" });
    const close = bar(page).getByRole("button", {
      name: "Close shared schedule",
    });
    for (const width of [768, 1024, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      for (const button of [close, save]) {
        await page.goto(SHARED);
        await expect(save, `${width}px`).toBeEnabled({ timeout: LOAD });
        await page.evaluate(() => document.fonts.ready);
        await expect
          .poll(() => faults(page), { message: `${width}px` })
          .toEqual([]);
        // Nothing else in the bar is over any part of it, so a click on its
        // edge is its own too.
        const over = await button.evaluate((el) => {
          const { left, right, top, height } = el.getBoundingClientRect();
          return [left + 2, (left + right) / 2, right - 2].flatMap((x) => {
            const hit = document.elementFromPoint(x, top + height / 2);
            return el.contains(hit)
              ? []
              : [`${x}: ${hit?.outerHTML.slice(0, 120)}`];
          });
        });
        expect(over, `${width}px`).toEqual([]);
        await button.click();
        await expect(save, `${width}px`).toHaveCount(0);
      }
    }
  });

  test("a tablet's schedules menu is labelled, names the open one, and fits a short window", async ({
    page,
  }) => {
    await demo(page, 1440);
    await schedules(page, 7);
    await rename(page, LONG_NAME);
    await page.setViewportSize({ width: 768, height: 500 });
    const control = bar(page).getByRole("button", {
      name: new RegExp(`, ${LONG_NAME}$`),
    });
    await expect(control).toBeVisible();
    await expect(control.locator("[data-plan-name]")).toBeVisible();
    await control.click();
    const menu = page.getByRole("menu");
    await expect(menu.getByRole("group").first()).toHaveAccessibleName(
      "Schedules",
    );
    const box = await menu.boundingBox();
    expect((box?.y ?? 0) + (box?.height ?? 999)).toBeLessThanOrEqual(500 - 8);
    // Its last item can be reached.
    const last = menu.getByRole("menuitem").last();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
  });
});

for (const width of [1440, 320])
  test(`every control in the bar takes the kit's one focus ring, at ${width}px`, {
    tag: "@critical",
  }, async ({ page, isMobile }) => {
    test.skip(isMobile, "the keyboard's, sized by hand");
    test.slow();
    await demo(page, width);
    /** Every control the bar shows, for the count Tab should reach. */
    const rings = new Map<string, string[]>();
    let reached = 0;
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      // Past the ring's fade in.
      await page.waitForTimeout(200);
      const focused = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el?.closest('[data-slot="app-bar"]')) return null;
        // A schedule's tab draws it on its own box, round its button.
        const on = el.matches(".row-cover")
          ? el.closest("[data-glide-item]")
          : el;
        const style = getComputedStyle(on ?? el);
        const halo = style.boxShadow
          .split(/, (?=rgba?\(|oklab\(|color\()/)
          .filter((shadow) => !shadow.startsWith("rgba(0, 0, 0, 0)"));
        return {
          name: (el.ariaLabel ?? el.textContent ?? "").trim().slice(0, 24),
          ring: `outline ${style.outlineWidth} ${style.outlineStyle} ${style.outlineColor}; shadow ${halo.join(", ")}`,
        };
      });
      if (!focused) {
        if (reached > 0) break;
        continue;
      }
      reached += 1;
      rings.set(focused.ring, [
        ...(rings.get(focused.ring) ?? []),
        focused.name,
      ]);
    }
    expect(reached).toBeGreaterThan(width === 320 ? 2 : 10);
    expect([...rings], JSON.stringify([...rings])).toHaveLength(1);
    // The line clears 3:1 and the halo is soft round it (docs/RULES.md §8).
    expect([...rings.keys()][0]).toMatch(/^outline 1px solid .* 3px$/);
  });

/**
 * Opens the demo signed in, with every sync call answered by `sync`: the
 * save dot, its box, and the sizes the box has had since `watch()`.
 */
async function openSaveDot(
  page: Page,
  baseURL: string | undefined,
  sync: (route: Route) => Promise<void>,
) {
  await signInContext(page.context(), page.request, baseURL ?? "");
  await page.route("**/api/sync/**", sync);
  await page.goto("/schedule?demo=1");
  const box = page.getByRole("dialog", { name: "Where your changes are" });
  return {
    dot: bar(page).locator("[data-save-shape]:visible"),
    box,
    watch: () =>
      box.evaluate((el) => {
        const seen: string[] = [];
        new ResizeObserver(() => {
          const { offsetWidth: w, offsetHeight: h } = el as HTMLElement;
          if (seen.at(-1) !== `${w}×${h}`) seen.push(`${w}×${h}`);
        }).observe(el);
        (window as unknown as { __sizes: string[] }).__sizes = seen;
      }),
    sizes: () =>
      page.evaluate(() => (window as unknown as { __sizes: string[] }).__sizes),
  };
}

for (const [where, tag] of [
  ["desktop", "@critical"],
  ["phone", "@phone"],
] as const)
  test.describe(`the save dot's box, on a ${where}`, { tag }, () => {
    test.skip(
      ({ isMobile }) => isMobile !== (where === "phone"),
      `a ${where}'s bar`,
    );

    test("holds still as a retry saves, and is as wide as its sentence", async ({
      page,
      baseURL,
    }) => {
      let down = true;
      const { dot, box, watch, sizes } = await openSaveDot(
        page,
        baseURL,
        (route) =>
          down ? route.fulfill({ status: 500, body: "{}" }) : route.fallback(),
      );
      await expect(dot).toHaveAttribute("data-sync-status", "error", {
        timeout: LOAD,
      });
      await dot.click();
      await expect(box).toContainText("Couldn't save to your account.");
      await watch();
      down = false;
      await box.getByRole("button", { name: "Try again" }).click();
      await expect(box).toContainText("Saved to your account", {
        timeout: LOAD,
      });
      expect(await sizes()).toHaveLength(1);

      // Opened on the short sentence, the box is that and its own padding
      // (it was 288px for every state).
      await page.keyboard.press("Escape");
      await expect(box).toBeHidden();
      await dot.click();
      await expect(box).toContainText("Saved to your account");
      // Polled: the popover grows into place, from 96%.
      await expect
        .poll(() =>
          box.evaluate((el) => {
            const words = document.createRange();
            words.selectNodeContents(el.querySelector("p") ?? el);
            const style = getComputedStyle(el);
            const around = [
              style.paddingLeft,
              style.paddingRight,
              style.borderLeftWidth,
              style.borderRightWidth,
            ].reduce((sum, px) => sum + Number.parseFloat(px), 0);
            const spare =
              el.getBoundingClientRect().width -
              around -
              words.getBoundingClientRect().width;
            return Math.round(spare);
          }),
        )
        .toBe(0);
    });

    test("has the room a save on its way will need", async ({
      page,
      baseURL,
    }) => {
      let answer = () => {};
      const held = new Promise<void>((done) => {
        answer = done;
      });
      // None of its lazy code until the save is in: the box holds without it.
      let arrive = () => {};
      const late = new Promise<void>((done) => {
        arrive = done;
      });
      await page.route(/save-action[^/]*\.(js|tsx)/, async (route) => {
        await late;
        await route.continue();
      });
      const { dot, box, watch, sizes } = await openSaveDot(
        page,
        baseURL,
        async (route) => {
          await held;
          await route.fallback();
        },
      );
      await expect(dot).toHaveAttribute("data-save-shape", "saving", {
        timeout: LOAD,
      });
      await dot.click();
      await expect(box).toContainText("Saving to your account");
      await watch();
      answer();
      await expect(box.locator("p").first()).toContainText(
        "Saved to your account",
        { timeout: LOAD },
      );
      expect(await sizes()).toHaveLength(1);
      arrive();
    });
  });

test("a phone's bar cuts a long schedule name with an ellipsis before it drops it", {
  tag: "@critical",
}, async ({ page, isMobile }) => {
  test.skip(isMobile, "renamed on a desktop, then narrowed");
  await demo(page, 1280);
  await rename(page, LONG_NAME);
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    const name = bar(page)
      .getByRole("button", { name: `Spring 2027, ${LONG_NAME}` })
      .locator("[data-plan-name]");
    await expect(name, `${width}px`).toBeVisible();
    const drawn = await name.evaluate((el) => ({
      width: el.getBoundingClientRect().width,
      overflow: getComputedStyle(el).textOverflow,
    }));
    // Enough of it to know it by.
    expect(drawn.width, `${width}px`).toBeGreaterThanOrEqual(47.5);
    expect(drawn.overflow).toBe("ellipsis");
  }
});

test("a phone's bar never brings back a term tag it dropped", {
  tag: "@critical",
}, async ({ page, isMobile }) => {
  test.skip(isMobile, "one browser is enough");
  // Beside a failed catalog the tag came and went as it was tried again.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem("terpsicle:mock-data", "http");
    const seen: string[] = [];
    (window as unknown as { __tag: string[] }).__tag = seen;
    const tick = () => {
      const line = document.querySelector(
        "[data-slot=app-bar] button [data-term-name]",
      )?.parentElement;
      const tag = line?.querySelector("[data-term-tag]");
      if (line && tag) {
        const r = tag.getBoundingClientRect();
        const now =
          r.width > 0 && r.top < line.getBoundingClientRect().bottom - 1
            ? "shown"
            : "dropped";
        if (seen.at(-1) !== now) seen.push(now);
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.route("**/data/catalog/*/manifest.json*", (route) =>
    route.abort("failed"),
  );
  await page.goto("/schedule/generate?demo=1");
  await expect(
    bar(page).getByRole("button", { name: /^Spring 2027, / }),
  ).toBeVisible({ timeout: LOAD });
  // Past the catalog's failure and a try again.
  await page.waitForTimeout(9000);
  const seen = await page.evaluate(
    () => (window as unknown as { __tag: string[] }).__tag,
  );
  expect(seen.length, seen.join(", then ")).toBeLessThanOrEqual(1);
  // With no catalog there's nothing to check, so nothing says it's checking.
  await expect(bar(page).getByTestId("problems-checking")).toHaveCount(0);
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

test("on a phone's shared schedule, Save a copy and close take their own taps", {
  tag: "@phone",
}, async ({ page }) => {
  const save = bar(page).getByRole("button", { name: "Save a copy" });
  const close = bar(page).getByRole("button", {
    name: "Close shared schedule",
  });
  await haveTextFace(page);
  await page.goto(SHARED);
  await expect(save).toBeEnabled({ timeout: LOAD });
  for (const width of [430, 390, 375, 360, 320]) {
    await page.setViewportSize({ width, height: 700 });
    // The problem count drew over Close, so a tap on it opened Problems;
    // at 320px Share did too.
    for (const button of [close, save])
      await expect
        .poll(
          () =>
            button.evaluate((el) => {
              const { left, right, top, height } = el.getBoundingClientRect();
              return [left + 2, (left + right) / 2, right - 2].flatMap((x) => {
                const hit = document.elementFromPoint(x, top + height / 2);
                return el.contains(hit)
                  ? []
                  : [`${x}: ${hit?.outerHTML.slice(0, 120)}`];
              });
            }),
          { message: `${width}px` },
        )
        .toEqual([]);
  }
  await close.click();
  await expect(save).toHaveCount(0);
});
