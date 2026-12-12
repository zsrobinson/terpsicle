import { expect, type Locator, type Page, test } from "@playwright/test";

// Review r8 (docs/RULES.md, M1): the gliding fill reaches every list, one
// per group, and moving from one item to its neighbour it stays shown (never
// fading over the gap) and slides there. Plan's semester card faded between
// "Add a course" and "View schedule"; Travel's Accessible routes row had no
// fill; Register's "Copy all" and "Add to calendar" were two fills that
// faded; Home's lists had none.

async function centre(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("not drawn");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/**
 * Walks the pointer from `from`'s centre to `to`'s in small steps and
 * reports each step where the fill of the list `to` is in hid, and whether
 * it ended under `to` having slid (it was somewhere else a frame before).
 */
async function walk(page: Page, from: Locator, to: Locator) {
  const a = await centre(from);
  const b = await centre(to);
  await page.mouse.move(a.x, a.y);
  await page.waitForTimeout(250);
  const fillOf = (el: Element) =>
    el
      .closest("[data-glide]")
      ?.querySelector<HTMLElement>(":scope > [data-glide-fill]") ?? null;
  const shown = () =>
    to.evaluate((el, f) => {
      const fill = new Function("el", `return (${f})(el)`)(
        el,
      ) as HTMLElement | null;
      return fill?.dataset.shown === "true";
    }, fillOf.toString());
  expect(await shown(), "the fill shows on the first item").toBe(true);
  const sameList = await from.evaluate(
    (el, other) => el.closest("[data-glide]") === other.closest("[data-glide]"),
    await to.elementHandle(),
  );
  const hid: string[] = [];
  const steps = 16;
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(
      a.x + ((b.x - a.x) * i) / steps,
      a.y + ((b.y - a.y) * i) / steps,
    );
    if (!(await shown()))
      hid.push(
        `${Math.round(a.x + ((b.x - a.x) * i) / steps)},${Math.round(a.y + ((b.y - a.y) * i) / steps)}`,
      );
  }
  await page.waitForTimeout(250);
  // Where it came to rest: under `to`'s item (the row it's in).
  const under = await to.evaluate((el, f) => {
    const fill = new Function("el", `return (${f})(el)`)(
      el,
    ) as HTMLElement | null;
    if (!fill) return "no fill";
    let item: Element = el;
    for (
      let up = el.parentElement?.closest("[data-glide-item]");
      up && up.closest("[data-glide]") === el.closest("[data-glide]");
      up = up.parentElement?.closest("[data-glide-item]")
    )
      item = up;
    const f2 = fill.getBoundingClientRect();
    const r = item.getBoundingClientRect();
    return Math.abs(f2.top - r.top) <= 1 && Math.abs(f2.left - r.left) <= 1
      ? "under"
      : `fill at ${Math.round(f2.left)},${Math.round(f2.top)}, item at ${Math.round(r.left)},${Math.round(r.top)}`;
  }, fillOf.toString());
  return { sameList, hid, under };
}

/** A sample four-year plan, in Fall 2026: its Now term has both links. */
async function samplePlan(page: Page) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.clock.setFixedTime(new Date("2026-09-26T16:00:00Z"));
  await page.goto("/plan");
  await page.getByLabel("I started at UMD in").click();
  await page.getByRole("option", { name: "Fall 2025" }).click();
  await page
    .getByRole("button", { name: "Start from a sample", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Empty semesters", exact: true })
    .click();
  await page.getByRole("button", { name: "Use this sample" }).click();
}

test("Plan's semester card: one fill from Add a course to its links", async ({
  page,
}) => {
  await samplePlan(page);
  const fall = page.getByRole("region", { name: "Fall 2026", exact: true });
  const add = fall.getByRole("button", { name: "Add a course to Fall 2026" });
  const links = fall.getByRole("link");
  await expect(links.first()).toBeVisible();
  for (let i = 0; i < (await links.count()); i++) {
    const result = await walk(page, add, links.nth(i));
    expect(result).toEqual({ sameList: true, hid: [], under: "under" });
    const back = await walk(page, links.nth(i), add);
    expect(back).toEqual({ sameList: true, hid: [], under: "under" });
  }
});

// Review r8 (docs/RULES.md, R1–R3): "Add a course", "View schedule" and
// "View todos" are row actions, so they're rows of the card's list: its
// rows' height, corner and width. The ⋯ beside a row is a control, a pill.
test("Plan's semester card: one size and corner per role", async ({ page }) => {
  await samplePlan(page);
  for (const name of ["Fall 2026", "Spring 2027"]) {
    const card = page.getByRole("region", { name, exact: true });
    await expect(card.getByRole("link").first()).toBeVisible();
    const found = await card.evaluate((el) => {
      const out: string[] = [];
      const shape = (e: Element) => {
        const r = e.getBoundingClientRect();
        return {
          h: Math.round(r.height),
          w: Math.round(r.width),
          left: Math.round(r.left),
          radius: getComputedStyle(e).borderTopLeftRadius,
        };
      };
      const add = el.querySelector("[data-add-course]");
      if (!add) return ["no Add a course"];
      const row = shape(add);
      const rows = [
        ...el.querySelectorAll("ul > li"),
        ...el.querySelectorAll("a[href]"),
      ];
      for (const r of rows) {
        const s = shape(r);
        const words = r.textContent?.trim().slice(0, 20);
        if (s.h !== row.h || s.radius !== row.radius)
          out.push(
            `${words}: ${s.h}px, ${s.radius} (Add a course: ${row.h}px, ${row.radius})`,
          );
        if (s.left !== row.left || s.w !== row.w)
          out.push(
            `${words}: ${s.w}px at ${s.left} (Add a course: ${row.w}px at ${row.left})`,
          );
      }
      if (row.radius !== "10px") out.push(`a row's corner is ${row.radius}`);
      for (const more of el.querySelectorAll(
        "button[aria-label$=' options']",
      )) {
        const s = shape(more);
        if (Number.parseFloat(s.radius) < s.h / 2)
          out.push(
            `${more.getAttribute("aria-label")}: ${s.radius} on ${s.h}px`,
          );
      }
      return out;
    });
    expect(found, name).toEqual([]);
  }
});

test("Travel's Accessible routes row: a list of one, under the gliding fill", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/schedule/travel?demo=1");
  await page
    .getByRole("button", { name: /Typical pace · no extra time/ })
    .click();
  const row = page.getByRole("switch", { name: /Accessible routes/ });
  await expect(row).toBeVisible();
  // From the pace's segments above it, onto the row.
  const result = await walk(page, row, row);
  expect(result).toEqual({ sameList: true, hid: [], under: "under" });
});

// Review r11 (docs/RULES.md, C4, M1): Travel's segmented controls had no
// sliding fill, each segment lighting on its own. The track's one fill
// slides from segment to segment, under the current one too, never hiding.
test("Travel's segments: one fill slides across each track", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/schedule/travel?demo=1");
  await page
    .getByRole("button", { name: /Typical pace · no extra time/ })
    .click();
  for (const [name, first, last] of [
    ["Your pace", /^Slower/, /^Faster/],
    ["Extra time per trip", /^No extra time/, /^\+5 min/],
  ] as const) {
    const track = page.getByRole("radiogroup", { name });
    await expect(track).toBeVisible();
    expect(
      await track.locator(":scope > [data-glide-fill]").count(),
      `${name}: one fill`,
    ).toBe(1);
    const from = track.getByRole("radio", { name: first });
    const to = track.getByRole("radio", { name: last });
    expect(await walk(page, from, to), name).toEqual({
      sameList: true,
      hid: [],
      under: "under",
    });
    expect(await walk(page, to, from), name).toEqual({
      sameList: true,
      hid: [],
      under: "under",
    });
  }
});

test("Register's actions: one fill from Copy all to Add to your calendar", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/schedule/register?demo=1");
  const copy = page.getByRole("button", {
    name: /Copy all course and section codes/,
  });
  const calendar = page.getByRole("button", {
    name: /Add to your calendar/,
  });
  await expect(calendar).not.toHaveAttribute("aria-disabled", "true", {
    timeout: 20_000,
  });
  expect(await walk(page, copy, calendar)).toEqual({
    sameList: true,
    hid: [],
    under: "under",
  });
  expect(await walk(page, calendar, copy)).toEqual({
    sameList: true,
    hid: [],
    under: "under",
  });
});

for (const width of [1920, 1440])
  test(`the bar's end: one fill from the problem count to Share, at ${width}px`, async ({
    page,
  }) => {
    // Review r12: two lists, the fill fading out past the "18" count and
    // back in at the credits (0.62 opacity in its first frame).
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/schedule?demo=1");
    const header = page.locator("[data-slot=app-bar]");
    const problems = header.locator("[data-problems-slot] button").first();
    await expect(problems).not.toHaveAttribute(
      "aria-label",
      "Checking for problems",
      { timeout: 20_000 },
    );
    await page.evaluate(() => document.fonts.ready);
    const share = header.getByRole("button", { name: "Share" });
    expect(await walk(page, problems, share)).toEqual({
      sameList: true,
      hid: [],
      under: "under",
    });
    expect(await walk(page, share, problems)).toEqual({
      sameList: true,
      hid: [],
      under: "under",
    });
  });

test.describe("on a College Park clock", () => {
  // Home reads the person's own clock (review r10).
  test.use({ timezoneId: "America/New_York" });
  test("Home's lists glide: from one class to the next, over the walk between", async ({
    page,
  }) => {
    // Monday Feb 1, 2027, 9am in College Park: Spring 2027 is Now.
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.clock.setFixedTime(new Date("2027-02-01T14:00:00Z"));
    await page.goto("/schedule/courses?demo=1");
    await expect(
      page.getByRole("banner").getByRole("button", { name: "Share" }),
    ).toBeVisible();
    // Saved to IndexedDB, which Home reads.
    await page.waitForTimeout(1000);
    await page.goto("/home");
    const classes = page.getByRole("list", { name: "Today's classes" });
    const rows = classes.locator("[data-class-status]");
    await expect(rows.nth(1)).toBeVisible();
    // The walk between them fills in when the campus map loads; walked
    // before it, the rows moved under the pointer's path (it failed now
    // and then, the fill "hid" over a gap that had become the walk).
    await expect(classes.getByText(/min walk/).first()).toBeVisible();
    expect(await walk(page, rows.nth(0), rows.nth(1))).toEqual({
      sameList: true,
      hid: [],
      under: "under",
    });
    // Every other list on Home: its rows take the fill too.
    for (const list of await page.locator("main [data-glide] ul").all()) {
      const row = list.locator(":scope > li[data-row-target]").first();
      if (!(await row.count())) continue;
      expect(await walk(page, row, row)).toEqual({
        sameList: true,
        hid: [],
        under: "under",
      });
    }
  });
});
