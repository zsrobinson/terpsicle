import { expect, type Page, test } from "@playwright/test";
import { accountArea, pageHydrated } from "./account";

// The frame on an iPhone (the iPhone redesign's "frame and feedback"): edge
// to edge with the bars clear of the safe areas, the toolbar and status bar
// in the picked theme, a page that bounces only where it scrolls, and Share
// through the system's share sheet where a finger has one.

let errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

const bar = (page: Page) => page.locator('[data-slot="app-bar"]');

/** The page's code is running: "Sign in" appears once /api/me answers. */
async function hydrated(page: Page) {
  await pageHydrated(page);
  await expect(
    accountArea(page).getByRole("link", { name: "Sign in" }),
  ).toBeVisible();
}

/** The color the browser paints its toolbar with: the first tag that matches. */
function themeColor(page: Page) {
  return page.evaluate(() => {
    for (const meta of document.querySelectorAll<HTMLMetaElement>(
      'meta[name="theme-color"]',
    )) {
      const media = meta.getAttribute("media");
      if (!media || window.matchMedia(media).matches) return meta.content;
    }
    return null;
  });
}

async function pickTheme(page: Page, theme: "System" | "Light" | "Dark") {
  await accountArea(page).getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitemradio", { name: theme }).click();
  await page.keyboard.press("Escape");
}

test("the head runs the app edge to edge, in the app's colors", {
  tag: "@critical",
}, async ({ page }) => {
  await page.goto("/reviews");
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute(
    "content",
    "width=device-width, initial-scale=1, minimum-scale=1, viewport-fit=cover",
  );
  // "default": black-translucent's words are always white, and would vanish
  // on light paper.
  await expect(
    page.locator('meta[name="apple-mobile-web-app-status-bar-style"]'),
  ).toHaveAttribute("content", "default");
  await expect(page.locator('meta[name="theme-color"][media]')).toHaveCount(2);
});

// A first visit and a signed-out page are one composition (the kit's
// `StartPage`, docs/RULES.md §9): Plan's was centered in the height left
// over, so its mark sat 230px below Todo's and Chat's, and moved with the
// window.
test("every product's start page begins at one place, whatever the window's height", {
  tag: "@critical",
}, async ({ page }) => {
  // Three cold loads.
  test.slow();
  const starts: Record<string, number[]> = {};
  const size = page.viewportSize() ?? { width: 1440, height: 900 };
  for (const [path, title] of [
    ["/plan", "Start your four-year plan"],
    ["/todo", "See what's due"],
    ["/chat", "Chat rooms for your classes"],
  ] as const) {
    await page.setViewportSize(size);
    await page.goto(path);
    const heading = page.getByRole("heading", { level: 1, name: title });
    await expect(heading).toBeVisible({ timeout: 20_000 });
    const tops = async () => {
      const mark = heading.locator("xpath=../preceding-sibling::div");
      return [await mark.boundingBox(), await heading.boundingBox()].map(
        (box) => Math.round(box?.y ?? -1),
      );
    };
    const at = await tops();
    starts[path] = at;
    await page.setViewportSize({ ...size, height: size.height + 300 });
    expect(await tops(), `${path}, 300px taller`).toEqual(at);
  }
  expect(starts["/todo"]).toEqual(starts["/plan"]);
  expect(starts["/chat"]).toEqual(starts["/plan"]);
});

test("the toolbar color follows a picked theme, and the system on System", {
  tag: "@critical",
}, async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/reviews");
  await hydrated(page);
  const light = await themeColor(page);
  expect(light).toMatch(/^#[0-9a-f]{6}$/);

  await pickTheme(page, "Dark");
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  const dark = await themeColor(page);
  expect(dark).not.toBe(light);
  // The paper the page paints is the color the toolbar gets.
  expect(
    await page.evaluate(() =>
      getComputedStyle(document.documentElement)
        .getPropertyValue("--bg")
        .trim(),
    ),
  ).toBe(dark);

  // Before the app's code runs, from the head script.
  await page.reload();
  expect(await themeColor(page)).toBe(dark);
  await hydrated(page);
  expect(await themeColor(page)).toBe(dark);

  await pickTheme(page, "System");
  expect(await themeColor(page)).toBe(light);
  await page.emulateMedia({ colorScheme: "dark" });
  expect(await themeColor(page)).toBe(dark);

  await pickTheme(page, "Light");
  expect(await themeColor(page)).toBe(light);
});

test("the app never bounces as a page; a page you read does", {
  tag: "@critical",
}, async ({ page }) => {
  const overscroll = () =>
    page.evaluate(
      () => getComputedStyle(document.documentElement).overscrollBehaviorY,
    );
  await page.goto("/schedule");
  await expect(page.locator("[data-app-shell]")).toBeVisible();
  expect(await overscroll()).toBe("none");
  await page.goto("/reviews");
  await hydrated(page);
  expect(await overscroll()).toBe("auto");
});

test("a press shows at once, in the soft gray, where hovering can't", {
  tag: "@critical",
}, async ({ page, isMobile }) => {
  await page.goto("/reviews/cmsc351");
  await hydrated(page);
  // A row of the course's instructors: plain until it's hovered or pressed.
  const row = page
    .locator('li[class~="hover:bg-hover"]')
    .filter({ has: page.getByRole("link", { name: "Keiko Ashdown" }) })
    .first();
  await row.scrollIntoViewIfNeeded();
  await expect(row).toBeVisible();
  const background = () =>
    row.evaluate((el) => getComputedStyle(el).backgroundColor);
  const color = (token: string) =>
    page.evaluate((token) => {
      const probe = document.createElement("div");
      probe.style.backgroundColor = `var(${token})`;
      document.body.append(probe);
      const painted = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return painted;
    }, token);
  // A row's hover is the weak hover (docs/RULES.md §8); its press, the
  // soft gray itself.
  const hover = await color("--color-hover-weak");
  const press = await color("--hover");
  const box = await row.boundingBox();
  if (!box) throw new Error("no result row");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  // With a mouse, the hover's own fade has begun and runs out first.
  if (!isMobile) await expect.poll(background).toBe(hover);
  await page.mouse.down();
  // On a phone nothing hovers: the press alone paints it, with no fade in.
  expect(await background()).toBe(press);
});

test("the bar clears the notch", { tag: "@critical" }, async ({ page }) => {
  await page.goto("/reviews");
  await hydrated(page);
  // Playwright can't give the page real safe areas; an iPhone's, by name.
  await page.addStyleTag({
    content: ":root { --safe-top: 47px; --safe-bottom: 34px; }",
  });
  const box = await bar(page).boundingBox();
  // One top bar on every page, at every width (docs/decisions.md): its
  // 48px under the safe area, and the page starts under both.
  expect(box?.height).toBe(48 + 47);
  const main = await page.getByRole("main").boundingBox();
  expect(main?.y).toBeGreaterThanOrEqual(48 + 47);
  // The bar's first control, under the notch.
  const first = await page
    .locator('[data-slot="app-bar"] :is(a, button)')
    .filter({ visible: true })
    .first()
    .boundingBox();
  expect(first?.y).toBeGreaterThanOrEqual(47);
});

test.describe("Share", { tag: "@critical" }, () => {
  /** Stands in for the system's share sheet, or takes it away. */
  async function shareSheet(page: Page, present: boolean) {
    await page.addInitScript((present) => {
      const shared: ShareData[] = [];
      Object.assign(window, { __shared: shared });
      Object.defineProperty(Navigator.prototype, "share", {
        configurable: true,
        value: present
          ? async (data: ShareData) => {
              shared.push(data);
            }
          : undefined,
      });
      Object.defineProperty(Navigator.prototype, "canShare", {
        configurable: true,
        value: present ? () => true : undefined,
      });
    }, present);
  }

  const shared = (page: Page) =>
    page.evaluate(() =>
      (window as unknown as { __shared: ShareData[] }).__shared.map(
        (data) => data.url ?? "",
      ),
    );

  /** An icon in the family bar, at every width (docs/decisions.md, "One bar at the top"). */
  const shareButton = (page: Page) =>
    page.getByRole("banner").getByRole("button", { name: "Share" });

  async function openSchedule(page: Page) {
    await page.goto("/schedule/courses?demo=1");
    // Share comes with the demo's plan: a whole first load, slower on a
    // slow runner, not the 5s a control already on screen gets.
    await expect(shareButton(page)).toBeVisible({ timeout: 20_000 });
  }

  test("a phone's popover hands the link to the share sheet; a desktop's copies it", async ({
    page,
    isMobile,
  }) => {
    await shareSheet(page, true);
    await openSchedule(page);
    await shareButton(page).click();
    // The popover opens either way, so they see what they're sending.
    const popover = page.getByRole("dialog", { name: "Share Schedule A" });
    await expect(popover).toBeVisible();
    await expect(
      popover.getByRole("img", { name: "Schedule A's week" }),
    ).toBeVisible();
    if (isMobile) {
      expect(await shared(page)).toEqual([]);
      await popover.getByRole("button", { name: "Share link" }).click();
      await expect.poll(() => shared(page)).toHaveLength(1);
      const [link = ""] = await shared(page);
      expect(new URL(link).pathname).toBe("/schedule");
      expect(new URL(link).searchParams.has("plan")).toBe(true);
    } else {
      await expect(
        popover.getByRole("button", { name: "Copy link" }),
      ).toBeVisible();
      await expect(
        popover.getByRole("button", { name: "Copy picture" }),
      ).toBeVisible();
      expect(await shared(page)).toEqual([]);
    }
    await expect(
      popover.getByRole("button", { name: "Add to calendar" }),
    ).toBeVisible();
  });

  test("without a share sheet, a phone gets the popover and Copy link", async ({
    page,
  }) => {
    await shareSheet(page, false);
    await openSchedule(page);
    await shareButton(page).click();
    const popover = page.getByRole("dialog", { name: "Share Schedule A" });
    await expect(popover).toBeVisible();
    await expect(
      popover.getByRole("button", { name: "Copy link" }),
    ).toBeVisible();
  });
});
