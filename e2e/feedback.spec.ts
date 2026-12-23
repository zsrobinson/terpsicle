import { expect, type Page, test } from "@playwright/test";
import { openFeedback } from "./account";
import { scan } from "./axe";
import { demoPlanOnScreen } from "./schedule-calendar";

// "Send feedback" (docs/FEEDBACK.md) on the mock app, against the real
// Worker and local D1: a bug with its screenshot, whose private block
// labels are painted over; Undo; the phone drawer; axe on the open sheet;
// and the admin's pinned notes. Each run's words are its own, so runs and
// the two projects can share the local database.

let errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

// Screenshots of the whole page, on a busy machine.
test.describe.configure({ timeout: 90_000 });

const calendar = (page: Page) =>
  page.getByRole("region", { name: "Week calendar" });

const sheet = (page: Page) =>
  page.getByRole("dialog", { name: "Send feedback" });

async function openDemo(page: Page) {
  await page.goto("/schedule?demo=1");
  await demoPlanOnScreen(page);
}

/** Opens the sheet: the account menu's "Send feedback", at every width. */
async function openSheet(page: Page) {
  await openFeedback(page);
  await expect(sheet(page)).toBeVisible();
}

/**
 * Closes it as people do: Esc on desktop, a tap above the drawer on phones
 * (where a tapped control's tooltip would take an Esc first).
 */
async function closeSheet(page: Page, isMobile: boolean) {
  if (isMobile) await page.touchscreen.tap(195, 40);
  else await page.keyboard.press("Escape");
  await expect(sheet(page)).toBeHidden();
}

/** A unique note, so a check finds this run's own item. */
const unique = (words: string) =>
  `${words} ${Math.random().toString(36).slice(2, 8)}`;

test("a bug goes with its screenshot, labels blacked out, and Undo takes it back", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "the phone drawer has its own test");
  await openDemo(page);
  const block = calendar(page).locator("button[data-private]").first();
  await expect(block).toBeVisible();
  const box = await block.boundingBox();
  if (!box) throw new Error("the block has no box");

  await openFeedback(page);
  await expect(sheet(page)).toBeVisible();
  const shot = page.getByTestId("feedback-shot");
  await expect(shot).toBeVisible({ timeout: 30_000 });

  // The block's pixels in the image the sheet will send: one flat color,
  // so no letter of its label survives.
  const colors = await shot.evaluate(async (img: HTMLImageElement, rect) => {
    // The image on screen itself: its blob URL can be replaced while this
    // runs, and fetching it again then fails.
    await img.decode();
    const bitmap = await createImageBitmap(img);
    const scale = bitmap.width / window.innerWidth;
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    ctx.drawImage(bitmap, 0, 0);
    // Inset past the box's anti-aliased edge.
    const x = Math.ceil((rect.x + 3) * scale);
    const y = Math.ceil((rect.y + 3) * scale);
    const w = Math.floor((rect.width - 6) * scale);
    const h = Math.floor((rect.height - 6) * scale);
    const data = ctx.getImageData(x, y, w, h).data;
    const seen = new Set<string>();
    // Lossy WebP wobbles a little: round each channel to 16 levels.
    for (let i = 0; i < data.length; i += 4)
      seen.add(
        [data[i], data[i + 1], data[i + 2]]
          .map((v) => Math.round((v ?? 0) / 16))
          .join(","),
      );
    return seen.size;
  }, box);
  expect(colors).toBeLessThanOrEqual(2);

  const words = unique("The route map stays blank");
  await sheet(page).getByLabel("What happened?").fill(words);
  await sheet(page)
    .getByLabel(/What did you expect\?/)
    .fill("A map");
  const sent = page.waitForResponse("**/api/feedback/send");
  await sheet(page).getByRole("button", { name: "Send feedback" }).click();
  const response = await sent;
  expect(response.status()).toBe(200);
  const body = response.request().postDataJSON() as {
    kind: string;
    text: string;
    screenshot?: { type: string };
    context?: { actions: unknown[] };
  };
  expect(body).toMatchObject({ kind: "bug", text: words });
  expect(body.screenshot?.type).toMatch(/^image\/(webp|png)$/);
  expect(body.context?.actions.length).toBeGreaterThan(0);
  await expect(sheet(page)).toBeHidden();

  await expect(page.getByText("Sent. Thanks for telling us.")).toBeVisible();
  const undone = page.waitForResponse("**/api/feedback/undo");
  await page.getByRole("button", { name: "Undo" }).click();
  expect(await (await undone).json()).toEqual({ status: "undone" });
  await expect(
    page.getByText("Unsent. Your words are back in Send feedback."),
  ).toBeVisible();
  // The words are back for another try.
  await openFeedback(page);
  await expect(sheet(page).getByLabel("What happened?")).toHaveValue(words);
});

test("Edit blacks out what the mouse drags over, in the picture that's sent", {
  tag: "@critical",
}, async ({ page, isMobile }) => {
  test.skip(isMobile, "a phone's sheet isn't a popover the editor opens over");
  await openDemo(page);
  await openSheet(page);
  const shot = page.getByTestId("feedback-shot");
  await expect(shot).toBeVisible({ timeout: 30_000 });
  const before = await shot.getAttribute("src");

  await sheet(page).getByRole("button", { name: "Edit" }).click();
  const editor = page.getByRole("dialog", { name: "Edit the screenshot" });
  const canvas = editor.getByRole("img", { name: /^The screenshot/ });
  /** The canvas's pixel at this share of its width and height. */
  const pixel = (x: number, y: number) =>
    canvas.evaluate(
      (el, at) => {
        const c = el as HTMLCanvasElement;
        const px = [at.x * c.width, at.y * c.height, 1, 1] as const;
        return [...(c.getContext("2d")?.getImageData(...px).data ?? [])];
      },
      { x, y },
    );
  // The picture's there before anything is pressed.
  await expect.poll(async () => (await pixel(0.5, 0.5))[3]).toBe(255);
  expect(await pixel(0.3, 0.3)).not.toEqual([0, 0, 0, 255]);

  const box = await canvas.boundingBox();
  if (!box) throw new Error("the canvas has no box");
  const at = (share: number) =>
    [box.x + box.width * share, box.y + box.height * share] as const;
  await page.mouse.move(...at(0.2));
  await page.mouse.down();
  await page.mouse.move(...at(0.4), { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => pixel(0.3, 0.3)).toEqual([0, 0, 0, 255]);

  await editor.getByRole("button", { name: "Done" }).click();
  await expect(editor).toBeHidden();
  await expect(sheet(page)).toBeVisible();
  await expect(shot).not.toHaveAttribute("src", before ?? "");
  const sent = await shot.evaluate(async (img: HTMLImageElement) => {
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext("2d");
    ctx?.drawImage(img, 0, 0);
    return Math.max(
      ...(ctx
        ?.getImageData(c.width * 0.3, c.height * 0.3, 1, 1)
        .data.slice(0, 3) ?? [255]),
    );
  });
  // Black, give or take how the picture was compressed.
  expect(sent).toBeLessThan(8);
});

test("the sheet passes axe in both themes, and Esc keeps the draft", async ({
  page,
  isMobile,
}) => {
  await openDemo(page);
  const open = () => openSheet(page);
  await open();
  await expect(page.getByTestId("feedback-shot")).toBeVisible({
    timeout: 30_000,
  });
  await scan(page, "feedback sheet");
  await sheet(page).getByTestId("feedback-screenshot").uncheck();
  await expect(
    sheet(page).getByText(
      "Without a screenshot, it's harder to see what you saw.",
    ),
  ).toBeVisible();
  // Clicked into, as a person would (a tooltip would take the first Esc).
  await sheet(page).getByLabel("What happened?").click();
  await sheet(page).getByLabel("What happened?").fill("Half a thought");
  await closeSheet(page, isMobile);
  await page.emulateMedia({ colorScheme: "dark" });
  await open();
  await expect(sheet(page).getByLabel("What happened?")).toHaveValue(
    "Half a thought",
  );
  await scan(page, "feedback sheet, dark");
});

test("phones get a drawer, from the account menu on every bar", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "phones only");
  await openDemo(page);
  // The scheduler's bar has no room: it's in the account menu.
  await expect(
    page.getByTestId("feedback-button").filter({ visible: true }),
  ).toHaveCount(0);
  await openSheet(page);
  await sheet(page).getByRole("radio", { name: "Suggest a feature" }).tap();
  await expect(sheet(page).getByLabel("What would help?")).toBeVisible();
  await closeSheet(page, true);

  // Reviews' bar has no context, and it's in the account menu there too:
  // every phone bar ends the same way (docs/decisions.md).
  await page.goto("/reviews");
  await expect(
    page.getByTestId("feedback-button").filter({ visible: true }),
  ).toHaveCount(0);
  await openSheet(page);
  await expect(sheet(page).getByLabel("What happened?")).toBeVisible();
});

test("on a phone, a bar with the product's context sends Feedback to the menu", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "phones only");
  // Chat's bar carries its term ("Spring ’27" and its tag, on a phone),
  // which reads whole instead of "Sprin…".
  await page.goto(`/auth/test?return=${encodeURIComponent("/chat")}`);
  await page.getByRole("button", { name: "Sign in as Test Student" }).click();
  await page.waitForURL((url) => url.pathname.startsWith("/chat"));
  const bar = page.locator('[data-slot="app-bar"]');
  const term = bar
    .getByText(/^(Spring|Summer|Fall|Winter) (\d{4}|’\d{2})$/)
    .filter({ visible: true });
  await expect(term).toBeVisible({ timeout: 20_000 });
  await expect(
    page.getByTestId("feedback-button").filter({ visible: true }),
  ).toHaveCount(0);
  const whole = await term.evaluate((el) => el.scrollWidth <= el.clientWidth);
  expect(whole).toBe(true);
  await bar.getByRole("button", { name: /^Account: / }).click();
  await page.getByRole("menuitem", { name: "Send feedback" }).click();
  await expect(sheet(page)).toBeVisible();
});

test("it's in every page's bar, the site's own pages too, and not on /", async ({
  page,
  isMobile,
}) => {
  await page.goto("/reviews");
  // The bar's from md, the account menu's on a phone (docs/PRODUCT-MODEL.md
  // §2.2).
  await openFeedback(page);
  await expect(sheet(page)).toBeVisible();
  await page.keyboard.press("Escape");
  // The bar's end is the account cluster, the same on every page at a size
  // (docs/decisions.md, 2026-12-07, the product model's §2.2 and §2.5):
  // /privacy files its feedback as the site's.
  await page.goto("/privacy");
  await expect(
    page.getByRole("heading", { name: "Privacy", level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Feedback", level: 2 }),
  ).toBeVisible();
  if (!isMobile) {
    await expect(
      page
        .locator('[data-slot="app-bar"]')
        .getByTestId("feedback-button")
        .filter({ visible: true }),
    ).toHaveCount(1);
  }
  // The landing page has its own frame, with no account cluster.
  await page.goto("/?stay");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(
    page.getByTestId("feedback-button").filter({ visible: true }),
  ).toHaveCount(0);
});

test("the admin pins a note on an element, sees its dot, and undoes it", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "pinning is for the owner's desktop reviews");
  await page.goto(
    `/auth/test?return=${encodeURIComponent("/schedule?demo=1")}`,
  );
  await page.getByRole("button", { name: "Sign in as Test Admin" }).click();
  await expect(
    calendar(page)
      .getByRole("button", { name: /^CMSC351 0301/ })
      .first(),
  ).toBeVisible();

  await openFeedback(page);
  await sheet(page).getByRole("radio", { name: "Pin a note" }).click();
  await sheet(page)
    .getByRole("button", { name: "Pick something to pin" })
    .click();
  await expect(sheet(page)).toBeHidden();
  await expect(
    page.getByText("Click anything to pin a note on it"),
  ).toBeVisible();

  const target = page.getByRole("heading", { name: /^Schedule A/, level: 2 });
  await target.hover();
  await expect(page.getByTestId("feedback-pick-outline")).toBeVisible();
  // On its name, not the "Main schedule" badge beside it.
  await target.click({ position: { x: 8, y: 8 } });
  const note = unique("Make this bolder");
  await page.getByRole("textbox", { name: "Note" }).fill(note);
  const pinned = page.waitForResponse("**/api/feedback/pin");
  await page.getByRole("button", { name: "Pin", exact: true }).click();
  const response = await pinned;
  expect(response.status()).toBe(200);
  const body = response.request().postDataJSON() as {
    element: { selector: string; text: string };
    context: { theme: string };
    screenshot?: unknown;
    elementShot?: unknown;
  };
  expect(body.element.text).toContain("Schedule A");
  expect(body.screenshot).toBeDefined();
  expect(body.elementShot).toBeDefined();
  // The selector finds the element again.
  expect(
    await page.evaluate(
      (selector) => document.querySelector(selector)?.textContent ?? "",
      body.element.selector,
    ),
  ).toContain("Schedule A");

  await expect(page.getByText("Pinned.")).toBeVisible();
  const dot = page.getByRole("button", { name: new RegExp(`: ${note}$`) });
  await expect(dot).toBeVisible();

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(dot).toHaveCount(0);
});

test("the inbox shows what was sent, and a status change undoes", async ({
  page,
  baseURL,
  isMobile,
}) => {
  test.skip(isMobile, "the owner's inbox, on desktop");
  const words = unique("The sidebar forgets its width");
  await page.goto(`/auth/test?return=${encodeURIComponent("/admin/feedback")}`);
  await page.getByRole("button", { name: "Sign in as Test Admin" }).click();
  // Signed in and landed: a page opened before that is cut off by this one.
  await page.waitForURL("**/admin/feedback**");
  const sent = await page.request.post("/api/feedback/send", {
    data: { kind: "bug", product: "schedule", path: "/schedule", text: words },
    headers: { Origin: baseURL ?? "" },
  });
  expect(sent.status()).toBe(200);
  const { id } = (await sent.json()) as { id: string };

  await page.goto(`/admin/feedback?item=${id}`);
  const item = page.locator(`[data-feedback-item="${id}"]`);
  await expect(item.getByText(words)).toBeVisible();
  await scan(page, "feedback inbox");
  await item.getByRole("radio", { name: "Planned" }).click();
  await expect(page.getByText("Marked Planned")).toBeVisible();
  await expect(item).toHaveAttribute("aria-label", "Bug, Planned");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(item).toHaveAttribute("aria-label", "Bug, New");
  await expect(
    item.getByRole("link", { name: "Open GitHub issue" }),
  ).toHaveAttribute(
    "href",
    /^https:\/\/github\.com\/zsrobinson\/terpsicle\/issues\/new\?/,
  );
});

// Review r8: the sheet's buttons were 36px (the kind), 32px (Send) and
// 28px (Edit, Choose an image): one height for every control in it. The
// kind is the kit's segmented pill (review round 14), a control whose
// height is its track's: its segments sit inside it.
test("every button in the sheet is one height", async ({ page, isMobile }) => {
  test.skip(isMobile, "the phone drawer's are 44px targets, one height too");
  await openDemo(page);
  await openSheet(page);
  await expect(page.getByTestId("feedback-shot")).toBeVisible({
    timeout: 30_000,
  });
  const heights = await sheet(page).evaluate((el) =>
    [...el.querySelectorAll("button")]
      // The screenshot itself is a picture to press, not a control.
      .filter((b) => b.checkVisibility() && !b.querySelector("img"))
      .map(
        (b) =>
          `${(b.getAttribute("aria-label") ?? b.textContent ?? "").trim()}: ${Math.round((b.closest('[role="radiogroup"]') ?? b).getBoundingClientRect().height)}`,
      ),
  );
  expect(heights.length).toBeGreaterThan(3);
  expect(
    new Set(heights.map((h) => h.split(": ").at(-1))),
    heights.join(", "),
  ).toEqual(new Set(["32"]));
});

test("the context line's dots sit as far from the words after them as before", async ({
  page,
  isMobile,
}) => {
  // Review round 18: "Schedule ·  /schedule", a double space after each
  // "·" (a no-break space before it, the slot's empty rest after).
  test.skip(isMobile, "one line, drawn alike in the drawer");
  await openDemo(page);
  await openSheet(page);
  const line = page.getByTestId("feedback-context-line");
  await expect(line.locator("[data-phrase]").nth(1)).toBeVisible();
  const sides = await line.evaluate((el) => {
    const box = (node: Node) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      return range.getBoundingClientRect();
    };
    const phrases = [...el.querySelectorAll<HTMLElement>("[data-phrase]")];
    return phrases.slice(1).flatMap((phrase, i) => {
      const before = phrases[i];
      const slot = phrase.firstElementChild;
      const after = slot?.nextSibling;
      if (!before || !slot || !after) return [];
      // The dot alone, its spaces trimmed by the slot's line.
      const text = slot.firstChild;
      if (!text) return [];
      const range = document.createRange();
      const at = (text.textContent ?? "").indexOf("·");
      range.setStart(text, at);
      range.setEnd(text, at + 1);
      const dot = range.getBoundingClientRect();
      const words = before.lastChild ?? before;
      // Same row only: a dot that leads a row is clipped out of sight.
      if (Math.abs(box(words).top - dot.top) > 4) return [];
      return [
        Math.round(dot.left - box(words).right),
        Math.round(box(after).left - dot.right),
      ];
    });
  });
  expect(sides.length).toBeGreaterThan(1);
  for (let i = 0; i < sides.length; i += 2)
    expect(
      Math.abs((sides[i] ?? 0) - (sides[i + 1] ?? 0)),
      `space before and after a dot: ${sides.join(", ")}`,
    ).toBeLessThanOrEqual(1);
});
