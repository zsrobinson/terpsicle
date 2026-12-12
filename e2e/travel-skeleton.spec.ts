import { expect, type Page, test } from "@playwright/test";

// Review r10 (docs/RULES.md, L2): Travel's loading placeholder was the
// generic one, three bulleted rows at a 46px pitch with no settings line or
// group label, ~64px above where the connections land (56px apart). It's
// the shape of what loads: the settings line, a group label and rows at
// the connections' y and pitch.

async function boxes(page: Page, selector: string) {
  return page.locator(selector).evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { y: Math.round(r.y), height: Math.round(r.height) };
    }),
  );
}

test("Travel's placeholder has its rows where the connections land", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "the sidebar's panel, at 1280");
  await page.setViewportSize({ width: 1280, height: 900 });
  // Hold the panel's own chunk, so its placeholder shows until we let go.
  let release = () => {};
  const held = new Promise<void>((done) => {
    release = done;
  });
  await page.route(/\/src\/features\/travel\/travel-panel\.tsx/, async (r) => {
    await held;
    await r.continue();
  });
  await page.goto("/schedule?demo=1");
  await expect(
    page.getByRole("banner").getByRole("button", { name: "Share" }),
  ).toBeVisible({ timeout: 20_000 });
  await page
    .getByRole("navigation", { name: "Sidebar tabs" })
    .getByRole("button", { name: /^Travel/ })
    .click();
  const rows = page.locator("[data-travel-skeleton=row]");
  await expect(rows.first()).toBeVisible({ timeout: 20_000 });
  const settings = (await boxes(page, "[data-travel-skeleton=settings]"))[0];
  const label = (await boxes(page, "[role=status] [data-section-header]"))[0];
  const placeholder = await boxes(page, "[data-travel-skeleton=row]");

  release();
  const connections = page.getByRole("region", { name: "Connections" });
  await expect(connections.locator("li").nth(2)).toBeVisible({
    timeout: 20_000,
  });
  const loadedSettings = await page
    .getByRole("button", { name: /Typical pace/ })
    .evaluate((el) => {
      const r = (el.parentElement ?? el).getBoundingClientRect();
      return { y: Math.round(r.y), height: Math.round(r.height) };
    });
  const loadedLabel = (
    await boxes(page, "section[aria-label=Connections] [data-section-header]")
  )[0];
  // Rows by group: the pitch is a group's own (a group's label sits
  // between the last row of one and the first of the next).
  const groups = await page
    .locator("section[aria-label=Connections] > section > ul")
    .evaluateAll((lists) =>
      lists.map((ul) =>
        [...ul.children].map((li) => {
          const r = li.getBoundingClientRect();
          return { y: Math.round(r.y), height: Math.round(r.height) };
        }),
      ),
    );
  expect(settings, "the settings line").toEqual(loadedSettings);
  expect(label?.y, "the group label").toBe(loadedLabel?.y);
  // The first row where the first connection lands, every row its
  // height, and the rows a connection's pitch apart.
  expect(placeholder.length).toBe(3);
  expect(placeholder[0], "the first row").toEqual(groups[0]?.[0]);
  const pitch = groups
    .filter((g) => g.length > 1)
    .map((g) => (g[1]?.y ?? 0) - (g[0]?.y ?? 0))[0];
  expect(pitch, "a group of two rows or more").toBeDefined();
  for (let i = 1; i < placeholder.length; i++)
    expect((placeholder[i]?.y ?? 0) - (placeholder[i - 1]?.y ?? 0)).toBe(pitch);
});
