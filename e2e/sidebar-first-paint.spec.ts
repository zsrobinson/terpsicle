import { expect, test } from "@playwright/test";

// Review round 15 (the owner): "Plan's sidebar and the Generate and
// Register sidebars: each must be at its final width and order on the
// first paint … Whatever arrives late above their contents takes reserved
// room or goes below." From the first frame that draws it to settled, each
// region here holds its place: Generate's filters sat at y 234, then 550
// as the schedule's rows came above them, then 662 as their titles did;
// Register's "Copy all…" at y 152, then 658 as the checklist came.

const REGIONS = [
  {
    path: "/schedule/generate?demo=1",
    what: "Generate's filters",
    xpath: "//fieldset[@data-testid='gen-filters']",
  },
  {
    path: "/schedule/register?demo=1",
    what: "Register's Copy all",
    xpath:
      "//button[.//text()[contains(., 'Copy all course and section codes')]]",
  },
] as const;

for (const region of REGIONS)
  test(`${region.what} hold their place from the first frame`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "the desktop sidebar");
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript(
      ({ xpath }) => {
        const seen: { t: number; box: string }[] = [];
        (window as unknown as { __frames: typeof seen }).__frames = seen;
        const look = () => {
          const el = document.evaluate(
            xpath,
            document,
            null,
            XPathResult.FIRST_ORDERED_NODE_TYPE,
            null,
          ).singleNodeValue as Element | null;
          if (el && el.getClientRects().length > 0) {
            const r = el.getBoundingClientRect();
            seen.push({
              t: Math.round(performance.now()),
              box: `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}×${Math.round(r.height)}`,
            });
          }
          if (performance.now() < 15_000) requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      },
      { xpath: region.xpath },
    );
    // The catalog's departments come late, every run: on a fast machine
    // they beat the first frame and nothing could move, so the test held
    // nothing. What arrives late must not move the region.
    // Mock mode's data over HTTP, so the hold below reaches it
    // (src/state/data-source.ts, as Screens' `dataOverHttp`).
    await page.addInitScript(() =>
      localStorage.setItem("terpsicle:mock-data", "http"),
    );
    await page.route("**/data/catalog/*/dept/**", async (route) => {
      await new Promise((done) => setTimeout(done, 2500));
      await route.continue();
    });
    await page.goto(region.path);
    await expect(page.locator(`xpath=${region.xpath}`).first()).toBeVisible({
      timeout: 20_000,
    });
    // The held departments (2.5s) and the seats settle well inside this.
    await page.waitForTimeout(6500);
    const frames = (await page.evaluate(
      () =>
        (window as unknown as { __frames: { t: number; box: string }[] })
          .__frames,
    )) as { t: number; box: string }[];
    expect(frames.length).toBeGreaterThan(0);
    const first = frames[0];
    const moved = frames.filter((f) => f.box !== first?.box);
    expect(
      moved.slice(0, 2),
      `${region.what}: first ${JSON.stringify(first)}, then ${moved.length} frames elsewhere`,
    ).toEqual([]);
  });
