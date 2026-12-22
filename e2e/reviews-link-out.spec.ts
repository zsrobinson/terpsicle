import { expect, type Page, test } from "@playwright/test";
import { pageHydrated } from "./account";
import { longPress, lowerPlanDrawer } from "./plan-drawer";
import { raiseDrawer } from "./sidebar";
import { liveToasts } from "./toasts";

// Reviews as production has it while our pages are off: the purple tab
// opens the thin page in the frame (the owner, Dec 9), whose rows lead to
// PlanetTerp; the marketing page says it's PlanetTerp's. Schedule's reviews preview is PlanetTerp's, credited, with
// its ways out; Plan's course menu and Home's "To review"
// rows open PlanetTerp, and a row has its own Dismiss. Mock mode keeps our
// pages on so their code keeps running, so this spec answers /api/me with
// them off.

let errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/api/me", async (route) => {
    // A busy dev server can drop one: ask again once.
    const response = await route.fetch().catch(() => route.fetch());
    const json = await response.json();
    json.flags.reviewsPages = false;
    await route.fulfill({ response, json });
  });
  // e2e never touches the network: PlanetTerp is a stand-in page.
  await page
    .context()
    .route("https://planetterp.com/**", (route) =>
      route.fulfill({ contentType: "text/html", body: "<h1>PlanetTerp</h1>" }),
    );
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

const PLANETTERP = "https://planetterp.com";

/** A link to PlanetTerp that opens a new tab with no handle back. */
async function linksOut(link: ReturnType<Page["getByRole"]>) {
  await expect(link).toHaveAttribute("href", PLANETTERP);
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  await expect(link.locator("[data-outside-arrow]")).toBeVisible();
}

test("the purple tab opens the thin Reviews page, whose rows lead to PlanetTerp", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "the phone's tab bar has its own test");
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.goto("/schedule");
  const tabs = page.getByRole("navigation", { name: "Products" });
  // The owner, Dec 9: "Make Reviews a thin page inside Terpsicle". No tab
  // leaves the app.
  const reviews = tabs.getByRole("link", { name: "Reviews", exact: true });
  await expect(reviews).toHaveAttribute("href", "/reviews");
  await expect(reviews.locator("[data-outside-arrow]")).toHaveCount(0);
  await reviews.click();
  await expect(page).toHaveURL(/\/reviews$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Reviews" }),
  ).toBeVisible();

  // It hosts no review text: each row is a way out to PlanetTerp.
  const most = page.getByRole("list", { name: "Most reviewed" });
  const out = most.getByRole("link", { name: /on PlanetTerp$/ }).first();
  await expect(out).toHaveAttribute(
    "href",
    /^https:\/\/planetterp\.com\/professor\//,
  );
  await expect(out).toHaveAttribute("target", "_blank");
  await expect(out).toHaveAttribute("rel", "noopener noreferrer");
  // The whole row is the link (RULES §8); its end says where, with the arrow.
  await expect(
    most.getByRole("listitem").first().locator("[data-outside-arrow]"),
  ).toBeVisible();

  // Narrower, and off the products (the legal pages), the bar's mark for it
  // is the same way in: Reviews' page, in the same tab, with no arrow out.
  await page.setViewportSize({ width: 900, height: 800 });
  await page.goto("/privacy");
  await pageHydrated(page);
  const mark = page
    .getByRole("banner")
    .getByRole("link", { name: "Reviews", exact: true });
  await expect(mark).toHaveAttribute("href", "/reviews");
  await expect(mark).not.toHaveAttribute("target");
  await expect(mark.locator("[data-outside-arrow]")).toHaveCount(0);
  await mark.click();
  await expect(page).toHaveURL(/\/reviews$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Reviews" }),
  ).toBeVisible();
});

test("a phone reaches Reviews from Home, and its rows lead to PlanetTerp", {
  tag: "@phone",
}, async ({ page, isMobile }) => {
  test.skip(!isMobile, "Home's Reviews part is a phone's");
  await page.goto("/home");
  // The tab bar's Reviews is our page too: Home and five products, none
  // outside.
  const bar = page.getByRole("navigation", { name: "Tab bar" });
  await expect(bar.getByRole("link")).toHaveCount(6);
  await expect(bar.getByRole("link", { name: "Reviews" })).toHaveAttribute(
    "href",
    "/reviews",
  );
  await expect(bar.locator(`a[href="${PLANETTERP}"]`)).toHaveCount(0);
  // The section's own link is the way to our page, as the bar's is from
  // `md`: same tab, no arrow.
  const reviews = page
    .getByRole("region", { name: "To review" })
    .getByRole("link", { name: "View reviews", exact: true });
  await expect(reviews).toHaveAttribute("href", "/reviews");
  await expect(reviews).not.toHaveAttribute("target");
  await expect(reviews.locator("[data-outside-arrow]")).toHaveCount(0);
  await reviews.tap();
  await expect(page).toHaveURL(/\/reviews$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Reviews" }),
  ).toBeVisible();
  // Each result there is the way out, with the arrow.
  const row = page
    .getByRole("list", { name: "Most reviewed" })
    .getByRole("listitem")
    .first();
  await expect(row.locator("[data-outside-arrow]")).toBeVisible();
  await expect(row.getByRole("link")).toHaveAttribute("target", "_blank");
});

test("the marketing page's Reviews step says it's PlanetTerp's", async ({
  page,
}) => {
  await page.goto("/?stay");
  const step = page.locator("section#reviews");
  await linksOut(step.getByRole("link", { name: "Reviews on PlanetTerp" }));
  await expect(step).toContainText("PlanetTerp rating");
  await expect(step).not.toContainText("anonymous");
});

test("Schedule's preview is PlanetTerp's, credited, and leads there", async ({
  page,
  isMobile,
}) => {
  await page.goto("/schedule/course/CMSC351?demo=1");
  const button = page
    .getByRole("button", { name: /^\d+ reviews? of / })
    .first();
  // On a phone, course details sit in the workbench drawer, which rests at
  // peek on arrival (docs/decisions.md): raised, its reviews show.
  if (isMobile) {
    await raiseDrawer(page);
    await button.tap();
  } else await button.click();
  const preview = page.locator("[data-instructor]").first();
  await expect(preview).toBeVisible();
  await expect(preview.getByTestId("pt-credit")).toHaveText(
    /^From PlanetTerp: ratings, reviews and grades\./,
  );
  const all = preview.getByRole("link", {
    name: /^Read all [\d,]+ on PlanetTerp$/,
  });
  await expect(all).toHaveAttribute(
    "href",
    /^https:\/\/planetterp\.com\/professor\/[a-z_]+$/,
  );
  await expect(all).toHaveAttribute("target", "_blank");
  await expect(all.locator("[data-outside-arrow]")).toBeVisible();
  await expect(
    preview.getByRole("link", { name: "Review on PlanetTerp" }),
  ).toHaveAttribute("target", "_blank");
  // Nothing in it leads to our own pages.
  await expect(preview.getByRole("link", { name: "View reviews" })).toHaveCount(
    0,
  );
});

test("Plan's course menu opens the course on PlanetTerp", async ({
  page,
  isMobile,
}) => {
  await page.clock.setFixedTime(new Date("2026-09-26T16:00:00Z"));
  await page.goto("/plan");
  await page.getByLabel("I started at UMD in").click();
  await page.getByRole("option", { name: "Fall 2025" }).click();
  await page
    .getByRole("button", { name: "Start your plan", exact: true })
    .click();
  // A phone stacks every semester on the page: its card, scrolled to the
  // top of the board, as a person would to use it.
  const fall = page.getByRole("region", { name: "Fall 2026", exact: true });
  if (isMobile)
    await fall.evaluate((el) => el.scrollIntoView({ block: "start" }));
  await fall.getByRole("button", { name: "Add a course to Fall 2026" }).click();
  await page.getByRole("searchbox", { name: "Search courses" }).fill("CMSC351");
  await page
    .getByRole("button", { name: "Add CMSC351 to Fall 2026", exact: true })
    .click();
  if (isMobile) await lowerPlanDrawer(page);
  // A phone's row has no ⋯: a long press opens the same menu.
  if (isMobile) await longPress(page, fall.getByText("CMSC351"));
  else await fall.getByRole("button", { name: "CMSC351 options" }).click();
  const item = page.getByRole("menuitem", { name: /Reviews on PlanetTerp/ });
  await expect(item).toHaveAttribute(
    "href",
    "https://planetterp.com/course/CMSC351",
  );
  await expect(item).toHaveAttribute("target", "_blank");
  await expect(
    page.getByRole("menuitem", { name: "View reviews" }),
  ).toHaveCount(0);
});

test("Home's instructors to review open PlanetTerp, and each can be dismissed", async ({
  page,
  isMobile,
}) => {
  // Late in Spring 2027, the demo's term: its instructors are reviewable.
  await page.clock.setFixedTime(new Date("2027-05-10T13:00:00Z"));
  await page.goto("/schedule/courses?demo=1");
  // The demo's plans load from the mock catalog, slowly on a busy machine.
  const bar = page.getByRole("banner");
  const share = bar.getByRole("button", { name: "Share" });
  if (isMobile) {
    await bar.getByRole("button", { name: /^Spring 2027, Schedule A/ }).tap();
    await expect(share).toBeHidden();
    await expect(
      page.getByRole("menuitem", { name: /^Share Schedule A/ }),
    ).toBeVisible();
  } else {
    await expect(share).toBeVisible({ timeout: 15_000 });
  }
  // Saved to IndexedDB, which Home reads.
  await page.waitForTimeout(1000);
  await page.goto("/home");
  const section = page.locator("section").filter({
    has: page.getByRole("heading", { name: "To review" }),
  });
  await expect(section).toBeVisible();
  // The section's own link stays in the app; each row is a way out.
  await expect(
    section.getByRole("link", { name: "View reviews" }),
  ).toHaveAttribute("href", "/reviews");
  const rows = section.getByRole("listitem");
  const first = rows.first().getByRole("link");
  await expect(first).toHaveAttribute(
    "href",
    /^https:\/\/planetterp\.com\/(professor|course)\//,
  );
  await expect(first).toHaveAttribute("target", "_blank");
  if (isMobile) {
    // Its title has loaded, and "Review" and Dismiss leave it no room to say
    // anything: under the name is the term alone, never a title cut to a word.
    const row = rows.first();
    await expect(row).toContainText("·");
    const shown = { useInnerText: true };
    await expect(row).toContainText("Spring 2027", shown);
    await expect(row).not.toContainText("·", shown);
    // With room, it's there.
    await page.setViewportSize({ width: 480, height: 844 });
    await expect(row).toContainText(/Spring 2027 · \w/, shown);
    await page.setViewportSize({ width: 390, height: 844 });
  }
  const dismiss = rows.first().getByRole("button", { name: /^Dismiss / });
  const label = await dismiss.getAttribute("aria-label");
  await dismiss.click();
  await expect(section.getByRole("button", { name: label ?? "" })).toHaveCount(
    0,
  );
  // Undo puts them back.
  await liveToasts(page).getByRole("button", { name: "Undo" }).click();
  await expect(
    section.getByRole("button", { name: label ?? "" }),
  ).toBeVisible();
});
