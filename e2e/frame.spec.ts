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

/** Each place the page's mark is drawn, frame by frame, from its first byte. */
function recordMark() {
  const w = window as unknown as { __marks: string[] };
  w.__marks = [];
  const frame = () => {
    const mark = [
      ...document.querySelectorAll<HTMLElement>(
        '[data-slot="empty-state-mark"]',
      ),
    ].find((el) => el.checkVisibility());
    if (mark) {
      const loading = mark.closest('[data-slot="start-page-skeleton"]');
      const at = `${loading ? "loading" : "page"} ${Math.round(mark.getBoundingClientRect().top)}`;
      if (w.__marks.at(-1) !== at) w.__marks.push(at);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

// A first visit and a signed-out page are one composition (the kit's
// `StartPage`, docs/RULES.md §9): Plan's was centered in the height left
// over, so its mark sat 150px below Todo's and Chat's, and moved with the
// window.
test("every product's start page begins at one place, whatever the window's height", {
  tag: ["@critical", "@phone"],
}, async ({ page }) => {
  // Three cold loads.
  test.slow();
  const size = page.viewportSize() ?? { width: 1440, height: 900 };
  const offset = size.width < 768 ? 32 : 64;
  for (const [path, title] of [
    ["/plan", "Start your four-year plan"],
    ["/todo", "See what's due"],
    ["/chat", "Chat rooms for your classes"],
  ] as const) {
    await page.setViewportSize(size);
    await page.goto(path);
    const start = page.locator('[data-slot="empty-state"]');
    const heading = start.getByRole("heading", { level: 1, name: title });
    await expect(heading).toBeVisible({ timeout: 20_000 });
    // The page's own, in the place of the Worker's (e2e/front-door.spec.ts).
    await expect(page.locator("#first-frame-end")).toHaveCount(0, {
      timeout: 20_000,
    });
    // From the top of the page's own place: the sheet's, under the bar.
    const tops = async () => {
      const boxes = {
        main: await page.getByRole("main").boundingBox(),
        mark: await start
          .locator('[data-slot="empty-state-mark"]')
          .boundingBox(),
        title: await heading.boundingBox(),
      };
      if (!boxes.main || !boxes.mark || !boxes.title)
        throw new Error(`${path}: not drawn: ${JSON.stringify(boxes)}`);
      return {
        mark: Math.round(boxes.mark.y - boxes.main.y),
        title: Math.round(boxes.title.y - boxes.main.y),
      };
    };
    // The title: past the mark's 40px and the 16px gap.
    const place = { mark: offset, title: offset + 56 };
    expect(await tops(), path).toEqual(place);
    await page.setViewportSize({ ...size, height: size.height + 300 });
    expect(await tops(), `${path}, 300px taller`).toEqual(place);
  }
});

test("Plan's first visit is drawn at its place from its first frame", {
  tag: ["@critical", "@phone"],
}, async ({ page }) => {
  // Its loading frames stood 24px, then 16px down, and the page 32px. The
  // Worker draws it now, and it stays while its code is on the way, however
  // late: never a loading state in the place of words already there.
  // The dev server names it by its path, a build by its file.
  let held = false;
  await page.route(/\/first-visit[^/]*\.(tsx|js)(\?|$)/, async (route) => {
    held = true;
    await new Promise((done) => setTimeout(done, 1500));
    await route.continue();
  });
  await page.addInitScript(recordMark);
  await page.goto("/plan");
  await expect(
    page.getByRole("button", { name: "Start your plan" }),
  ).toBeEnabled({ timeout: 20_000 });
  expect(held, "the page asked for that code").toBe(true);
  const marks = await page.evaluate(
    () => (window as unknown as { __marks: string[] }).__marks,
  );
  expect(marks.filter((mark) => mark.startsWith("loading"))).toEqual([]);
  expect(
    new Set(marks.map((mark) => mark.split(" ")[1])).size,
    marks.join(", "),
  ).toBe(1);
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
  // A row's hover is the weak hover (docs/RULES.md §8), its list's one
  // gliding fill under it (~/ui/glide); its press, the soft gray itself, on
  // the row.
  const hover = await color("--color-hover-weak");
  const press = await color("--hover");
  const box = await row.boundingBox();
  if (!box) throw new Error("no result row");
  const fill = () =>
    row.evaluate((el) => {
      const glide = el
        .closest("[data-glide]")
        ?.querySelector<HTMLElement>("[data-glide-fill]");
      if (!glide) return null;
      return {
        shown: glide.dataset.shown === "true",
        color: getComputedStyle(glide).backgroundColor,
        top: Math.round(glide.getBoundingClientRect().top),
      };
    });
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  if (!isMobile)
    await expect
      .poll(fill)
      .toEqual({ shown: true, color: hover, top: Math.round(box.y) });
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

  /**
   * An icon in the family bar (docs/decisions.md, "One bar at the top"); a
   * phone's bar has no room for it, and its schedules' menu has "Share …".
   */
  const shareButton = (page: Page) =>
    page.getByRole("banner").getByRole("button", { name: "Share" });

  /** Opens the schedule's Share: its icon, or a phone's menu row. */
  async function openShare(page: Page, isMobile: boolean) {
    await page.goto("/schedule/courses?demo=1");
    // Share comes with the demo's plan: a whole first load, slower on a
    // slow runner, not the 5s a control already on screen gets.
    if (!isMobile) {
      await expect(shareButton(page)).toBeVisible({ timeout: 20_000 });
      await shareButton(page).click();
      return;
    }
    const plans = page
      .getByRole("banner")
      .getByRole("button", { name: /^Spring 2027, Schedule A/ });
    await expect(plans).toBeVisible({ timeout: 20_000 });
    await expect(shareButton(page)).toBeHidden();
    await plans.tap();
    await page.getByRole("menuitem", { name: /^Share Schedule A/ }).tap();
  }

  test("a phone's popover hands the link to the share sheet; a desktop's copies it", async ({
    page,
    isMobile,
  }) => {
    await shareSheet(page, true);
    await openShare(page, isMobile);
    // The popover (a phone's sheet) opens either way, so they see what
    // they're sending.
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
    isMobile,
  }) => {
    await shareSheet(page, false);
    await openShare(page, isMobile);
    const popover = page.getByRole("dialog", { name: "Share Schedule A" });
    await expect(popover).toBeVisible();
    await expect(
      popover.getByRole("button", { name: "Copy link" }),
    ).toBeVisible();
  });
});
