import { expect, type Locator, type Page, test } from "@playwright/test";
import { addressOf, SCREENS } from "../screens/registry";
import { signInNewUser } from "../test-user";

// Review r9 (docs/RULES.md §8): the gliding fill faded out over the open
// product's tab (Schedule, Plan, Chat, Todo; Home's wordmark) and over the
// open rail tab, and back in past it: 17 steps of fade crossing "Schedule",
// 8 on a rail tab. It slides on under every selected item now, which keeps
// its own selected look. A sweep across each, in 6px steps from the item
// before it to the item after it: the fill never hides or fades, and it
// passes the selected item on its way.

// The bar's product tabs and the rail are a desktop's; a finger draws no fill.
test.beforeEach(({ isMobile }) => {
  test.skip(isMobile, "a pointer's hover, on a desktop");
});

/** The fill of the glide list `item` is in. */
function fillOf(item: Locator) {
  return item.evaluate((el) => {
    const fill = el
      .closest("[data-glide]")
      ?.querySelector<HTMLElement>(":scope > [data-glide-fill]");
    if (!fill) return null;
    const box = fill.getBoundingClientRect();
    return {
      shown: fill.dataset.shown === "true",
      opacity: Number(getComputedStyle(fill).opacity),
      // On an item that wears the fill's own look, the fill steps aside.
      resting: fill.dataset.resting !== undefined,
      left: Math.round(box.left),
      top: Math.round(box.top),
    };
  });
}

/**
 * Sweeps from `before`'s centre over `selected` to `after`'s, along the
 * list's axis, in 6px steps; returns every step where the fill hid or
 * faded, and whether it was ever on the selected item.
 */
async function sweep(
  page: Page,
  before: Locator,
  selected: Locator,
  after: Locator,
  axis: "x" | "y",
) {
  const a = await before.boundingBox();
  const s = await selected.boundingBox();
  const b = await after.boundingBox();
  if (!a || !s || !b) throw new Error("not drawn");
  const from =
    axis === "x"
      ? { x: a.x + a.width / 2, y: s.y + s.height / 2 }
      : { x: s.x + s.width / 2, y: a.y + a.height / 2 };
  // Read again as it goes: an open name moves the tabs after it along.
  const middle = (box: typeof b) =>
    axis === "x" ? box.x + box.width / 2 : box.y + box.height / 2;
  let to = middle(b);
  await page.mouse.move(from.x, from.y);
  await page.waitForTimeout(300);
  const faded: string[] = [];
  let passed = false;
  const start = axis === "x" ? from.x : from.y;
  const step = to > start ? 6 : -6;
  for (let v = start; step > 0 ? v <= to : v >= to; v += step) {
    await page.mouse.move(axis === "x" ? v : from.x, axis === "x" ? from.y : v);
    const fill = await fillOf(selected);
    if (!fill) throw new Error("no fill");
    if (!fill.shown || (fill.opacity < 0.95 && !fill.resting))
      faded.push(
        `${Math.round(v)}: shown ${fill.shown}, opacity ${fill.opacity.toFixed(2)}`,
      );
    const at = await selected.boundingBox();
    to = middle((await after.boundingBox()) ?? b);
    if (
      at &&
      Math.abs(fill.left - Math.round(at.x)) <= 1 &&
      Math.abs(fill.top - Math.round(at.y)) <= 1
    )
      passed = true;
    if (!passed) {
      // Let a slide land before the next step, so the check above can see it.
      await page.waitForTimeout(20);
    }
  }
  return { faded, passed };
}

/** A product's tab in the bar. */
const productTab = (page: Page) => (name: string) =>
  page.getByRole("banner").getByRole("link", { name, exact: true }).first();

const PRODUCTS = [
  {
    path: "/schedule/courses?demo=1",
    name: "Schedule",
    prev: null,
    next: "Reviews",
  },
  { path: "/chat", name: "Chat", prev: "Reviews", next: "Plan" },
  { path: "/plan", name: "Plan", prev: "Chat", next: "Todo" },
  { path: "/todo", name: "Todo", prev: "Plan", next: null },
] as const;

for (const product of PRODUCTS)
  test(`the fill slides under the open product's tab: ${product.name}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(product.path);
    const tab = productTab(page);
    const selected = tab(product.name);
    await expect(selected).toHaveAttribute("aria-current", "page", {
      timeout: 20_000,
    });
    await page.waitForTimeout(500);
    // Schedule is the first tab and Todo the last: onto it, and back the
    // way it came.
    const before = product.prev ? tab(product.prev) : selected;
    const after = product.next ? tab(product.next) : selected;
    const there = await sweep(page, before, selected, after, "x");
    expect(there).toEqual({ faded: [], passed: true });
    const back = await sweep(page, after, selected, before, "x");
    expect(back).toEqual({ faded: [], passed: true });
  });

test("the fill slides under the open rail tab, in both directions", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/schedule/generate?demo=1");
  const rail = page.getByRole("navigation", { name: "Sidebar tabs" });
  const selected = rail.getByRole("button", {
    name: /^Generate/,
    pressed: true,
  });
  await expect(selected).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(500);
  const before = rail.getByRole("button", { name: /^Search/ });
  const after = rail.getByRole("button", { name: /^Problems/ });
  expect(await sweep(page, before, selected, after, "y")).toEqual({
    faded: [],
    passed: true,
  });
  expect(await sweep(page, after, selected, before, "y")).toEqual({
    faded: [],
    passed: true,
  });
  // Resting on it, the tab looks as it does selected: one layer of the
  // hover's fill, never the fill and the tab's own stacked darker.
  await page.mouse.move(0, 0);
  await page.waitForTimeout(400);
  const alone = await selected.screenshot();
  const box = await selected.boundingBox();
  if (!box) throw new Error("not drawn");
  await page.mouse.move(box.x + box.width / 2, box.y + 4);
  await page.waitForTimeout(400);
  expect(await selected.screenshot()).toEqual(alone);
});

// A task, to do or done, is on paper of its own, and gives it up to the
// list's fill at once: never the two stacked, and no gray left on a done one
// that would read as a hover (docs/RULES.md §8).
for (const colorScheme of ["light", "dark"] as const)
  test(`a done task has one fill, pointed at or not: ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    const state = SCREENS.find(
      (s) => s.route === "/todo" && s.state === "ELMS connected",
    );
    if (!state) throw new Error("no such state");
    await signInNewUser(page, "/privacy");
    await state.setup?.(page, "desktop", colorScheme);
    await page.goto(addressOf(state, "desktop", colorScheme));
    await state.ready?.(page, "desktop");
    const card = page.getByTestId("todo-chip").filter({
      has: page.getByRole("checkbox", { name: "Done: Project 2" }),
    });
    const fills = () =>
      card.evaluate((el) => {
        const fill = el
          .closest("[data-glide]")
          ?.querySelector<HTMLElement>("[data-glide-fill]");
        return {
          own: getComputedStyle(el).backgroundColor,
          list: fill?.dataset.shown === "true" && !("resting" in fill.dataset),
        };
      });
    const over = async (dy: number) => {
      const box = await card.boundingBox();
      if (!box) throw new Error("not drawn");
      await page.mouse.move(box.x + box.width / 2, box.y + box.height + dy);
    };
    const pointed = { own: "rgba(0, 0, 0, 0)", list: true };
    await page.mouse.move(0, 0);
    const paper = await fills();
    expect(paper.own).not.toBe(pointed.own);
    expect(paper.list).toBe(false);
    await over(-6);
    expect(await fills()).toEqual(pointed);

    await card.getByRole("checkbox").click();
    await expect(card.getByRole("checkbox")).toBeChecked();
    await page.mouse.move(0, 0);
    await expect.poll(fills).toEqual(paper);
    await over(-6);
    expect(await fills()).toEqual(pointed);
  });
