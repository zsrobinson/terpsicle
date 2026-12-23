import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { newYorkClock } from "../src/core/todo/list";
import {
  TEST_FEED_TOKENS,
  testFeedIcs,
  testFeedLink,
} from "../src/core/todo/test-feed";
import { signInNewUser } from "./test-user";
import { liveToasts } from "./toasts";

// Terpsicle Todo's calendar (docs/V3.md §3.9) on `pnpm dev:mock`: test-mode
// sign-in, and the Worker's fixture feeds (TEST_FEED_TOKENS) in place of
// ELMS. Every test has a fresh account, so feeds, tasks and preferences
// are isolated across workers and retries.

let errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

/** Axe in both themes (the app follows the system's). */
async function axe(page: Page, what: string) {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await scan(page, `${what} (${colorScheme})`);
  }
  await page.emulateMedia({ colorScheme: "light" });
}

// Floating layers (menus, popovers, tooltips) are dropped from every rule
// here, where the shared scan (./axe) exempts them from the landmark rule
// alone. PR 2 (Todo, with Todo's loading state) moves this to the shared
// scan (the owner, review round 15).
async function scan(page: Page, what: string) {
  await page.waitForTimeout(250);
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .exclude("[data-floating]")
    .analyze();
  expect
    .soft(
      violations.map((v) => ({
        rule: v.id,
        nodes: v.nodes.map((n) => n.target.join(" ")),
      })),
      `axe violations: ${what}`,
    )
    .toEqual([]);
}

/** A same-origin POST from the page, as the app makes them. */
function post(page: Page, name: string, body: unknown = {}) {
  return page.evaluate(
    async ([name, body]) => {
      const response = await fetch(`/api/${name}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      return response.status;
    },
    [name, body] as const,
  );
}

/** A date `days` from `date`, as the URL and date fields take it. */
function shift(date: string, days: number): string {
  const next = new Date(`${date}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
}

/** New York's date today. */
const today = () => newYorkClock(Date.now()).date;

/** The bar: the week, with ELMS's line under it, and the sync cloud. */
const elms = (page: Page) => page.getByRole("banner");

/**
 * Opens Todo's sync from the bar's cloud: ELMS's and the account's syncs,
 * Sync now, and ELMS's link. A popover on a desktop, a sheet on a phone.
 */
async function openElms(page: Page) {
  await elms(page).getByRole("button", { name: "Sync" }).click();
  const dialog = page.getByRole("dialog", { name: "Sync" });
  await expect(dialog).toBeVisible();
  return dialog;
}

/** Your tasks: the sidebar on a desktop; on a phone, its drawer, raised. */
async function showPanel(page: Page, isMobile: boolean) {
  if (!isMobile) return;
  await page.locator("[data-drawer-peek]").click({ timeout: 20_000 });
  await expect(page.locator("[data-workbench-drawer]")).not.toHaveAttribute(
    "data-snap",
    "peek",
  );
}

/** Hides a course, from its row's ⋯. */
async function hideCourse(page: Page, code: string) {
  const row = page.getByRole("listitem", { name: code, exact: true });
  await row.hover();
  await row.getByRole("button", { name: `${code} options` }).click();
  await page.getByRole("menuitem", { name: `Hide ${code}` }).click();
}

/** The whole week's bar, in the panel. */
const weekBar = (page: Page) =>
  page.getByRole("progressbar", { name: /, every course$/ });

test("signed out, /todo is the front door", async ({ page }) => {
  await page.goto("/todo");
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "See what's due",
    }),
  ).toBeVisible();
  // What Todo does, said before signing in, over a sample week.
  await expect(
    page.getByText(/^Your assignments from ELMS and your own tasks/),
  ).toBeVisible();
  await expect(page.getByText("Example", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Sign in (test mode)" }),
  ).toBeVisible();
  await axe(page, "front door");
});

test("connect ELMS, check things off on the week as its bars fill, move around, disconnect with Undo", {
  tag: "@critical",
}, async ({ page, isMobile }) => {
  test.setTimeout(120_000);
  await signInNewUser(page, "/todo");

  // The first visit: what lands here, and its two ways in.
  await expect(
    page.getByRole("heading", { name: "See what's due" }),
  ).toBeVisible();
  // The week's range: "Sep 28 – Oct 4", or a phone's "Dec 14–20" within a
  // month.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/\d ?– ?\w/);
  await expect(elms(page)).toContainText("ELMS isn't connected");
  await axe(page, "first visit");

  await expect(
    page.getByRole("main").getByRole("link", { name: "Connect ELMS" }),
  ).toHaveAttribute("href", "/todo/connect");
  // The bar's sync takes the link too.
  const connect = await openElms(page);
  const link = connect.getByLabel("ELMS calendar link");
  const submit = connect.getByRole("button", { name: "Connect ELMS" });
  // Once the popover's pop-in has settled.
  await expect
    .poll(async () => (await link.boundingBox())?.height ?? 0)
    .toBeGreaterThanOrEqual(isMobile ? 44 : 32);
  await axe(page, "connect ELMS");
  await link.fill("https://elms.umd.edu/calendar");
  await submit.click();
  // The Calendar page, not its feed: said for what it is, kept to fix.
  await expect(
    connect.getByText(/^That's a page in ELMS, not your calendar feed\./),
  ).toBeVisible();
  await expect(link).toHaveValue("https://elms.umd.edu/calendar");

  await link.fill(testFeedLink(TEST_FEED_TOKENS.gone));
  await submit.click();
  // Test mode's gone link answers 404: the reset-link sentence.
  await expect(
    connect.getByText(/^ELMS doesn't know that link anymore/),
  ).toBeVisible();
  await expect(link).toHaveValue("");

  await link.fill(testFeedLink(TEST_FEED_TOKENS.calendar));
  await submit.click();
  // Connected: it closes, and the sidebar says when ELMS last synced.
  await expect(connect).toBeHidden();
  await expect(elms(page)).toContainText(
    /(ELMS s|S)ynced (just now|1 minute ago)/,
  );
  await expect(page.locator("body")).not.toContainText(
    TEST_FEED_TOKENS.calendar,
  );
  // Nothing marks an exam or Gradescope any more.
  await expect(page.getByText("Gradescope", { exact: true })).toHaveCount(0);

  // The week Project 2 (due tomorrow) is in.
  await page.goto(`/todo?date=${shift(today(), 1)}`);
  const project = page.getByRole("checkbox", { name: "Done: Project 2" });
  await expect(project).toBeVisible();
  await axe(page, "week");

  // Phones get a 44px target.
  const box = await page.locator("label", { has: project }).boundingBox();
  if (isMobile) expect(box?.height).toBeGreaterThanOrEqual(44);

  // The week's bar fills by one as it's checked off.
  const bar = weekBar(page);
  await expect(bar).toHaveAttribute("aria-valuenow", "0");
  const total = Number(await bar.getAttribute("aria-valuemax"));
  expect(total).toBeGreaterThanOrEqual(2);
  await project.click();
  await expect(bar).toHaveAttribute("aria-valuenow", "1");
  await expect(bar).toHaveAttribute("aria-valuetext", `1 of ${total} done`);
  // A check has Undo, like every change: it comes back, then goes again.
  // Undo sits at the end of its row where the row is in sight (a phone's
  // list, 10C), and in a toast where it isn't (the desktop's week).
  if (isMobile)
    await page.getByRole("button", { name: "Undo: Project 2" }).click();
  else {
    await expect(page.getByText("Marked Project 2 done")).toBeVisible();
    await liveToasts(page).getByRole("button", { name: "Undo" }).click();
  }
  await expect(bar).toHaveAttribute("aria-valuenow", "0");
  await expect(project).not.toBeChecked();
  await project.click();
  await expect(bar).toHaveAttribute("aria-valuenow", "1");

  // Done marks are the server's: they survive a reload.
  await page.reload();
  await expect(project).toBeChecked();
  await expect(weekBar(page)).toHaveAttribute("aria-valuenow", "1");

  // Each week is a URL that Back and a copied link keep.
  const title = await page.getByRole("heading", { level: 1 }).textContent();
  // In the bar, or leading the page where a phone's bar has no room.
  await page
    .getByRole("navigation", { name: "Weeks" })
    .getByRole("link", { name: "Ahead a week" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).not.toHaveText(
    title ?? "",
  );
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title ?? "");
  if (!isMobile) {
    // Keys: N ahead, T back to today's week.
    // On a day's name, not the space under it (that starts a task).
    await page.locator("main").click({ position: { x: 5, y: 5 } });
    await page.keyboard.press("n");
    await expect(page).toHaveURL(/date=/);
    await page.keyboard.press("t");
    await expect(page).toHaveURL(/\/todo$/);
  }

  // An old link to the month or the list opens the week.
  await page.goto("/todo?view=month");
  // The week's range: "Sep 28 – Oct 4", or a phone's "Dec 14–20" within a
  // month.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/\d ?– ?\w/);
  await expect(page.getByRole("checkbox").first()).toBeVisible();

  // ?day= opens that day's week (the due-tomorrow push links there).
  await page.goto(`/todo?day=${today()}`);
  await expect(elms(page)).toContainText(/(ELMS s|S)ynced /);

  // Disconnect: at once, Undo in the toast, no dialog.
  const settings = await openElms(page);
  await settings
    .getByRole("link", { name: "Disconnect or add a file" })
    .click();
  await expect(page).toHaveURL(/\/todo\/connect$/);
  await expect(
    page.getByRole("heading", { name: "ELMS link", level: 1 }),
  ).toBeVisible();
  await expect(page.getByText(/ELMS is connected/)).toBeVisible();
  await axe(page, "connect page");
  await page.getByRole("button", { name: "Disconnect" }).click();
  await expect(page.getByLabel(/ELMS calendar link/)).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText(/ELMS is connected/)).toBeVisible();

  await page.getByRole("button", { name: "Disconnect" }).click();
  await expect(liveToasts(page).getByText("ELMS disconnected")).toBeVisible();
  await expect(liveToasts(page).getByText("ELMS disconnected")).toBeHidden({
    timeout: 15_000,
  });
  await page.reload();
  await expect(page.getByLabel(/ELMS calendar link/)).toBeVisible();

  // A calendar file instead: read here, only its items sent.
  await page.getByTitle("Choose a calendar file (.ics)").setInputFiles({
    name: "deadlines.ics",
    mimeType: "text/calendar",
    buffer: Buffer.from(testFeedIcs(today())),
  });
  await expect(
    page.getByText("Added 6 deadlines from the file."),
  ).toBeVisible();
  await page.goto(`/todo?date=${shift(today(), 1)}`);
  await expect(page.getByText("Project 2")).toBeVisible();
  await expect(elms(page)).toContainText("ELMS isn't connected");
  const offer = await openElms(page);
  await expect(
    offer.getByText(/Some deadlines came from a file/),
  ).toBeVisible();
  expect(await post(page, "todo/import-file", { items: [] })).toBe(200);
});

test("ELMS's settings sync now and take a new link", async ({ page }) => {
  await signInNewUser(page, "/todo");
  expect(
    await post(page, "todo/connect", {
      url: testFeedLink(TEST_FEED_TOKENS.calendar),
    }),
  ).toBe(200);
  await page.reload();
  await expect(elms(page)).toContainText(/(ELMS s|S)ynced /);
  const settings = await openElms(page);
  await expect(settings.getByText(/^Synced /)).toBeVisible();
  await axe(page, "sync");
  // Just connected: ELMS was read moments ago, and says so.
  await settings.getByRole("button", { name: "Sync now" }).click();
  await expect(
    settings.getByText(
      "We asked ELMS in the last 5 minutes. Try again in a few minutes.",
    ),
  ).toBeVisible();
  // The same link again, as a new one: it takes it, and closes.
  await settings.getByRole("button", { name: "Paste a new ELMS link" }).click();
  await settings
    .getByLabel("ELMS calendar link")
    .fill(testFeedLink(TEST_FEED_TOKENS.calendar));
  await settings.getByRole("button", { name: "Save the new link" }).click();
  await expect(settings).toBeHidden();
  await expect(elms(page)).toContainText(/(ELMS s|S)ynced /);
  expect(await post(page, "todo/disconnect")).toBe(200);
});

test("each course's bar for the week, and hiding a course with Undo", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(90_000);
  await signInNewUser(page, "/todo");
  expect(
    await post(page, "todo/connect", {
      url: testFeedLink(TEST_FEED_TOKENS.calendar),
    }),
  ).toBe(200);
  // The week Reading response 3 (ENGL101, in three days) is in.
  await page.goto(`/todo?date=${shift(today(), 3)}`);
  await expect(page.getByText("Reading response 3").first()).toBeVisible();
  await showPanel(page, isMobile);

  // Each course: its words and its bar, in its color.
  const courses = page.getByRole("list", { name: "Courses" });
  const engl = courses.getByRole("listitem", { name: "ENGL101" });
  await expect(engl.getByText(/^0 of 1/)).toBeVisible();
  await expect(
    engl.getByRole("progressbar", { name: "ENGL101 this week" }),
  ).toHaveAttribute("aria-valuetext", "0 of 1 done");
  await axe(page, "the week's bars");

  // The context-menu key on its row opens what its ⋯ holds
  // (docs/RULES.md §8).
  if (!isMobile) {
    const pick = engl.getByRole("button", { name: "ENGL101", exact: true });
    const items = page.getByRole("menuitem");
    await pick.focus();
    await page.keyboard.press("Shift+F10");
    await expect(items.filter({ hasText: "Hide ENGL101" })).toBeVisible();
    const pressed = await items.allInnerTexts();
    await page.keyboard.press("Escape");
    await expect(items).toHaveCount(0);
    await expect(pick).toBeFocused();
    await engl.getByRole("button", { name: "ENGL101 options" }).focus();
    await page.keyboard.press("Enter");
    await expect(items).toHaveText(pressed, { useInnerText: true });
    await page.keyboard.press("Escape");
    await expect(items).toHaveCount(0);
  }

  // Hide a course from its row: its items go, with Undo.
  const before = Number(await weekBar(page).getAttribute("aria-valuemax"));
  await hideCourse(page, "ENGL101");
  await expect(engl.getByText("Hidden")).toBeVisible();
  await expect(weekBar(page)).toHaveAttribute(
    "aria-valuemax",
    String(before - 1),
  );
  await liveToasts(page).getByRole("button", { name: "Undo" }).click();
  await expect(weekBar(page)).toHaveAttribute("aria-valuemax", String(before));

  // Hidden again, it stays hidden: it's the account's, like done marks.
  await hideCourse(page, "ENGL101");
  await expect(engl.getByText("Hidden")).toBeVisible();
  await page.reload();
  await showPanel(page, isMobile);
  await expect(engl.getByText("Hidden")).toBeVisible();
  await expect(page.getByText("Reading response 3")).toHaveCount(0);
  await engl.getByRole("button", { name: "Show ENGL101" }).click();
  await expect(page.getByText("Reading response 3").first()).toBeVisible();

  // A press narrows the week to it, in the URL: a reload keeps it, and Back
  // shows every course again.
  const pick = engl.getByRole("button", { name: "ENGL101", exact: true });
  await pick.click();
  await expect(page).toHaveURL(/[?&]course=ENGL101\b/);
  await page.reload();
  await showPanel(page, isMobile);
  await expect(pick).toHaveAttribute("aria-pressed", "true");
  await page.goBack();
  await expect(page).not.toHaveURL(/course=/);
  await expect(pick).toHaveAttribute("aria-pressed", "false");
  expect(await post(page, "todo/disconnect")).toBe(200);
});

test("add tasks in plain words, change one, delete it with Undo", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(120_000);
  await signInNewUser(page, "/todo");

  // Without ELMS, the first visit's "Add a task" goes to the panel's field,
  // or opens it in a phone's sheet.
  await page
    .getByRole("main")
    .getByRole("button", { name: "Add a task", exact: true })
    .click();
  const composer = page.getByRole("textbox", { name: "New task" });
  await expect(composer).toBeFocused();
  await composer.fill("Email my advisor");
  await composer.press("Enter");
  // No date: under No date, in the panel or a phone's list.
  const noDate = page.getByRole("region", { name: "No date" });
  await expect(noDate.getByText("Email my advisor")).toBeVisible();

  // The date and time read from the words, said under the field. A phone's
  // sheet closed to show the task; the drawer's + opens it again.
  if (isMobile) {
    await expect(composer).toHaveCount(0);
    await page
      .locator("[data-workbench-drawer]")
      .getByRole("button", { name: "Add a task", exact: true })
      .first()
      .click();
  } else await expect(composer).toHaveValue("");
  await composer.fill("Office hours tomorrow 3pm");
  const form = page.getByRole("form", { name: "Add a task" });
  const due = form.getByRole("button", { name: /^Due: / });
  await expect(due).toHaveText(
    // "ET" for a browser in another time zone.
    new RegExp(`${Number(shift(today(), 1).slice(8))}, 3pm( ET)?$`),
  );
  await axe(page, "the composer");
  await composer.press("Enter");

  // It lands on tomorrow, in tomorrow's week.
  const tomorrow = shift(today(), 1);
  await page.goto(`/todo?date=${tomorrow}`);
  const day = page.locator(`#day-${tomorrow}`);
  await expect(day.getByText("Office hours")).toBeVisible();

  // A phone's + by a day's name, or a click on the day's empty space on a
  // desktop, starts a task there: the day's own form, not the panel's.
  const other = isMobile ? tomorrow : shift(today(), 2);
  await page.goto(`/todo?date=${other}`);
  await page
    .getByRole("button", {
      name: new RegExp(`^Add a task on .+ ${Number(other.slice(8))}$`),
    })
    .click();
  const onDay = page.getByRole("dialog", { name: /^Add a task/ });
  await expect(onDay.getByRole("textbox", { name: "New task" })).toBeFocused();
  await expect(onDay.getByRole("button", { name: /^Due: / })).toHaveText(
    new RegExp(` ${Number(other.slice(8))}$`),
  );
  await page.keyboard.press("Escape");
  await expect(onDay).toHaveCount(0);

  // Change it in the same form: a new title, and no date.
  await page.goto(`/todo?date=${tomorrow}`);
  if (isMobile) {
    // A phone's row opens its details in a sheet, with Edit in it.
    await day
      .getByRole("button", { name: "Office hours", exact: true })
      .click();
    const sheet = page.getByRole("dialog", { name: "Office hours" });
    await expect(
      sheet.getByRole("menuitem", { name: "Move a day later" }),
    ).toBeVisible();
    await axe(page, "an item's details");
    await sheet.getByRole("menuitem", { name: "Edit" }).click();
  } else {
    await day
      .getByRole("button", { name: "Office hours", exact: true })
      .click();
  }
  // Over its card, or in a phone's sheet.
  const editor = page.getByRole("form", { name: "Edit task" });
  const title = editor.getByRole("textbox", { name: "Title" });
  await expect(title).toBeFocused();
  await title.fill("Office hours, bring Project 2");
  await editor.getByRole("button", { name: /^Due: / }).click();
  await page
    .getByRole("dialog", { name: "Due" })
    .getByRole("button", { name: "No date" })
    .click();
  await editor.getByRole("button", { name: "Save task" }).click();
  await expect(noDate.getByText("Office hours, bring Project 2")).toBeVisible();

  // Delete: at once, no dialog, and Undo puts it back. From its ⋯, or a
  // phone's details sheet.
  if (isMobile) {
    await noDate
      .getByRole("button", {
        name: "Office hours, bring Project 2",
        exact: true,
      })
      .click();
    await page
      .getByRole("dialog", { name: "Office hours, bring Project 2" })
      .getByRole("menuitem", { name: "Delete" })
      .click();
  } else {
    await noDate.getByText("Office hours, bring Project 2").hover();
    await noDate
      .getByRole("button", { name: "Office hours, bring Project 2 options" })
      .click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
  }
  await expect(noDate.getByText("Office hours, bring Project 2")).toHaveCount(
    0,
  );
  await expect(
    liveToasts(page).getByText("Deleted Office hours, bring Project 2"),
  ).toBeVisible();
  // No dialog asks first, and a phone's details sheet has gone with it: at
  // most its drawer is left.
  await expect(
    page
      .getByRole("dialog")
      .filter({ hasNot: page.getByRole("heading", { name: "Sidebar" }) }),
  ).toHaveCount(0);
  await liveToasts(page).getByRole("button", { name: "Undo" }).click();
  await expect(noDate.getByText("Office hours, bring Project 2")).toBeVisible();
  await page.reload();
  await expect(noDate.getByText("Office hours, bring Project 2")).toBeVisible();
});

test("⌘Z takes back a check on the week, as its Undo does, and a delete", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "a keyboard's shortcut");
  await signInNewUser(page, "/todo");
  await expect(
    page.getByRole("main").getByRole("button", { name: "Add a task" }).first(),
  ).toBeVisible();
  await page.keyboard.press("q");
  await expect(page.getByRole("textbox", { name: "New task" })).toBeFocused();
  // Today: on the week, whichever day it is.
  await page.keyboard.type("Practice midterm today 11:30pm");
  await page.keyboard.press("Enter");
  const box = page.getByRole("checkbox", { name: "Done: Practice midterm" });
  await box.click();
  await expect(box).toBeChecked();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(box).not.toBeChecked();
  await expect(liveToasts(page)).toHaveCount(0);

  const card = page.getByRole("button", { name: "Practice midterm" }).first();
  await card.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await expect(box).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(box).toBeVisible();
});

test("the check that finishes the week sends confetti off its bar, once", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await signInNewUser(page, "/todo");
  // Two of your own tasks today, one already done.
  const day = today();
  for (const [uid, title] of [
    ["own-confetti-aaaa1", "Lab 5"],
    ["own-confetti-aaaa2", "Quiz 3"],
  ])
    expect(
      await post(page, "todo/save-task", {
        uid,
        title,
        courseCode: "CMSC216",
        dueDate: day,
        dueTime: null,
      }),
    ).toBe(200);
  expect(
    await post(page, "todo/done", { uid: "own-confetti-aaaa1", done: true }),
  ).toBe(200);
  await page.goto("/todo");
  // The week loads after the account: as long as the page's first wait.
  await expect(weekBar(page)).toHaveAttribute("aria-valuetext", "1 of 2 done", {
    timeout: 20_000,
  });

  const confetti = page.locator("canvas[data-confetti]");
  await page.getByRole("checkbox", { name: "Done: Quiz 3" }).first().click();
  await expect(weekBar(page)).toHaveAttribute("aria-valuetext", "All 2 done");
  // Off the week's bar, over the page without taking a click, then gone.
  await expect(confetti).toHaveCount(1);
  await expect(confetti).toHaveAttribute("aria-hidden", "true");
  await expect(confetti).toHaveCSS("pointer-events", "none");
  await expect(confetti).toHaveCount(0, { timeout: 5_000 });

  // A week that opens done sends none.
  await page.reload();
  await expect(weekBar(page)).toHaveAttribute("aria-valuetext", "All 2 done", {
    timeout: 20_000,
  });
  await page.waitForTimeout(1_000);
  await expect(confetti).toHaveCount(0);
});

test("weeks start on Monday, whatever an account saved before", async ({
  page,
}) => {
  await signInNewUser(page, "/todo");
  // A Wednesday.
  await page.goto("/todo?date=2026-09-30");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    /^Sep 28 – Oct 4/,
  );
  await expect(page.getByRole("radio", { name: "Sunday" })).toHaveCount(0);
});

test.describe("the sidebar", () => {
  test.skip(({ isMobile }) => isMobile, "Phones have no sidebar");

  test("is resizable like Schedule's and Plan's, and keeps its width", async ({
    page,
  }) => {
    await signInNewUser(page, "/todo");
    const aside = page.getByRole("complementary", { name: "Sidebar" });
    await expect(aside).toBeVisible();
    const handle = page.getByRole("separator", { name: "Sidebar width" });
    await handle.dblclick();
    await expect(handle).toHaveAttribute("aria-valuenow", "360");
    const start = (await aside.boundingBox())?.width ?? 0;
    expect(Math.round(start)).toBe(360);
    // Dragged 60px wider.
    const box = await handle.boundingBox();
    if (!box) throw new Error("no handle");
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 60, y, { steps: 6 });
    await page.mouse.up();
    await expect(handle).toHaveAttribute("aria-valuenow", "420");
    await expect
      .poll(async () => Math.round((await aside.boundingBox())?.width ?? 0))
      .toBe(420);
    // The one width every workbench shares, kept for next time.
    await page.reload();
    await expect(
      page.getByRole("separator", { name: "Sidebar width" }),
    ).toHaveAttribute("aria-valuenow", "420");
    // Schedule reads it from the prefs it keeps, where Todo saved it.
    await page.goto("/schedule?demo=1");
    await expect(
      page.getByRole("separator", { name: "Sidebar width" }),
    ).toHaveAttribute("aria-valuenow", "420", { timeout: 20_000 });
  });
});

test("on the board, a card's course keeps clear of its dot, and the panel's title is on its ⋯'s line", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "The board is a desktop's");
  await signInNewUser(page, "/todo");
  expect(
    await post(page, "todo/save-task", {
      uid: "own-card-gap-aaaa1",
      title: "Problem set",
      courseCode: "CMSC216",
      dueDate: today(),
      dueTime: 23 * 60 + 59,
    }),
  ).toBe(200);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/todo");
  await expect(
    page.getByRole("checkbox", { name: "Done: Problem set" }),
  ).toBeVisible({ timeout: 20_000 });
  // A laptop, then the narrowest board: less room than "CMSC216 11:59pm" needs.
  for (const width of [1440, 1290]) {
    await page.setViewportSize({ width, height: 900 });
    // Seven columns, not the list, which shows only days with something due.
    await expect(page.locator("main [id^=day-]")).toHaveCount(7);
    const cards = await page.getByTestId("todo-chip").evaluateAll((chips) =>
      chips.flatMap((chip) => {
        const code = chip.querySelector("p .ident");
        const dot = chip.querySelector("p > .size-2");
        const time = chip.querySelector("p .tnum");
        if (!code || !dot || !time) return [];
        const card = chip.getBoundingClientRect();
        return [
          {
            gap: Math.round(
              code.getBoundingClientRect().left -
                dot.getBoundingClientRect().right,
            ),
            whole:
              time.getBoundingClientRect().right <= card.right &&
              time.getBoundingClientRect().bottom <= card.bottom,
          },
        ];
      }),
    );
    expect(cards.length).toBeGreaterThan(0);
    for (const card of cards) expect(card).toEqual({ gap: 10, whole: true });
  }
  const header = page
    .getByRole("complementary", { name: "Sidebar" })
    .locator("[data-panel-header]");
  const middle = async (role: "heading" | "button") => {
    const box = await header.getByRole(role).boundingBox();
    return box ? box.y + box.height / 2 : Number.NaN;
  };
  expect(
    Math.abs((await middle("heading")) - (await middle("button"))),
  ).toBeLessThanOrEqual(1);
});

test("on a phone, every control on the week is thumb-sized", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "The hit areas are for touch");
  await signInNewUser(page, "/todo");
  expect(
    await post(page, "todo/connect", {
      url: testFeedLink(TEST_FEED_TOKENS.calendar),
    }),
  ).toBe(200);
  await page.goto(`/todo?date=${shift(today(), 1)}`);
  await expect(
    page.getByRole("checkbox", { name: "Done: Project 2" }),
  ).toBeVisible();
  await showPanel(page, true);
  // Each control's target: its box, or the `hit` area around it.
  const targets = await page.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLElement>(
        ":is(main, [data-drawer-panel]) :is(a[href], button, label, input)",
      ),
    ]
      // A checkbox's own input sits inside its label, which is the target;
      // a field's label for a screen reader alone isn't one.
      .filter(
        (el) =>
          el.getClientRects().length > 0 &&
          !(el instanceof HTMLInputElement && el.type === "checkbox") &&
          !el.classList.contains("sr-only"),
      )
      .map((el) => {
        const box = el.getBoundingClientRect();
        const hit = getComputedStyle(el, "::after");
        const around = hit.content !== "none" && hit.position === "absolute";
        return {
          name:
            el.getAttribute("aria-label") ??
            el.textContent?.trim().slice(0, 40) ??
            "",
          check: el.tagName === "LABEL" && el.querySelector("[role=checkbox]"),
          add: /^Add a task on /.test(el.getAttribute("aria-label") ?? ""),
          // Words inside a sentence are exempt (WCAG 2.5.8, inline).
          inline: getComputedStyle(el).display === "inline",
          width: Math.max(box.width, around ? Number.parseFloat(hit.width) : 0),
          height: Math.max(
            box.height,
            around ? Number.parseFloat(hit.height) : 0,
          ),
        };
      }),
  );
  expect(targets.length).toBeGreaterThan(10);
  const small = targets.filter(
    (t) =>
      !t.inline &&
      (Math.min(t.width, t.height) < 24 ||
        ((t.check || t.add) && Math.min(t.width, t.height) < 44)),
  );
  expect(small).toEqual([]);
  expect(targets.some((t) => t.add)).toBe(true);
  expect(await post(page, "todo/disconnect")).toBe(200);
});

test("a course wears Schedule's color on a browser that's never seen it, with no wrong one first", async ({
  page,
  browser,
  isMobile,
}) => {
  const userId = await signInNewUser(page, "/settings");
  expect(
    await post(page, "todo/connect", {
      url: testFeedLink(TEST_FEED_TOKENS.calendar),
    }),
  ).toBe(200);
  // As another device saved it: CMSC216 in pink, which no default picks.
  const at = new Date().toISOString();
  const id = `plan_e2e_${userId}`;
  expect(
    await post(page, "sync/push", {
      docs: [
        {
          kind: "plan",
          id,
          baseRev: 0,
          body: {
            id,
            termId: "202701",
            name: "Schedule A",
            order: 0,
            createdAt: at,
            updatedAt: at,
            colors: { CMSC216: "pink" },
            courses: [
              {
                courseCode: "CMSC216",
                sectionCode: "0101",
                snapshot: { instructors: [], delivery: "f2f", meetings: [] },
              },
            ],
          },
        },
      ],
    }),
  ).toBe(200);

  const device = await browser.newContext({
    viewport: isMobile ? { width: 390, height: 844 } : undefined,
    isMobile,
    hasTouch: isMobile,
  });
  const fresh = await device.newPage();
  // Every color CMSC216's dots are drawn in, frame by frame.
  await fresh.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { seenDots: seen });
    const look = () => {
      for (const code of document.querySelectorAll("main .ident")) {
        if (code.textContent !== "CMSC216") continue;
        const dot = code
          .closest("li")
          ?.querySelector<HTMLElement>('[style*="background-color"]');
        const color = dot?.style.backgroundColor;
        if (color && seen.at(-1) !== color) seen.push(color);
      }
      requestAnimationFrame(look);
    };
    look();
  });
  await signInNewUser(fresh, `/todo?date=${shift(today(), 1)}`, userId);
  const seen = () =>
    fresh.evaluate(
      () => (window as unknown as { seenDots: string[] }).seenDots,
    );
  await expect
    .poll(seen, { timeout: 15_000 })
    .toEqual(["var(--course-pink-dot)"]);
  // And a while later, with everything in.
  await fresh.waitForTimeout(1000);
  expect(await seen()).toEqual(["var(--course-pink-dot)"]);
  await device.close();
});

test("someone with no schedules sees their dots at once on a second visit, however slow the account is", async ({
  page,
}) => {
  test.slow();
  await signInNewUser(page, "/todo");
  const date = shift(today(), 1);
  expect(
    await post(page, "todo/save-task", {
      uid: "own-second-visit-01",
      title: "Lab report",
      courseCode: "CMSC216",
      dueDate: date,
      dueTime: null,
    }),
  ).toBe(200);
  const dot = page
    .locator(`#day-${date} li`, { hasText: "Lab report" })
    .locator('[style*="background-color"]');
  await page.goto(`/todo?date=${date}`);
  await expect(dot).toBeVisible({ timeout: 15_000 });
  // The account has answered, with no schedules in it, and said so here.
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise((resolve) => {
            const open = indexedDB.open("terpsicle");
            open.onerror = () => resolve(false);
            open.onsuccess = () => {
              const db = open.result;
              const row = db
                .transaction("settings")
                .objectStore("settings")
                .get("sync");
              row.onsuccess = () => {
                db.close();
                resolve(row.result !== undefined);
              };
              row.onerror = () => resolve(false);
            };
          }),
      ),
    )
    .toBe(true);

  // The next visit's sync never answers: its dots don't wait for it. Without
  // that they'd show once Todo has given up on it, 4 seconds after it asks.
  // Timed from the navigation, in the page, so a slow load can't hide the
  // wait; a load too slow to tell is tried again.
  await page.route("**/api/sync/**", () => {});
  await page.addInitScript(() => {
    const look = () => {
      const dot = [...document.querySelectorAll("main li")]
        .find((row) => row.textContent?.includes("Lab report"))
        ?.querySelector('[style*="background-color"]');
      if (dot) Object.assign(window, { dotAt: performance.now() });
      else requestAnimationFrame(look);
    };
    look();
  });
  await expect(async () => {
    await page.goto(`/todo?date=${date}`);
    await expect(dot).toBeVisible({ timeout: 15_000 });
    expect(
      await page.evaluate(() => (window as unknown as { dotAt: number }).dotAt),
    ).toBeLessThan(4_000);
  }).toPass({ timeout: 45_000 });
});

// docs/RULES.md §7: a time says "ET" when the reader's clock isn't New
// York's, and the week's cards say it as the phone's list does.
for (const [where, timezoneId, says] of [
  ["Los Angeles", "America/Los_Angeles", /11:59pm\s*ET$/],
  ["New York", "America/New_York", /11:59pm$/],
] as const)
  test.describe(`a reader in ${where}`, () => {
    test.use({ timezoneId, viewport: { width: 1280, height: 800 } });
    test(`reads a due time on the week ${where === "New York" ? "as it is" : 'with "ET"'}`, async ({
      page,
      isMobile,
    }) => {
      test.skip(isMobile, "the week's columns");
      await signInNewUser(page, "/todo");
      const date = shift(today(), 1);
      expect(
        await post(page, "todo/save-task", {
          uid: "own-eastern-time-01",
          title: "Lab report",
          courseCode: "CMSC216",
          dueDate: date,
          dueTime: 23 * 60 + 59,
        }),
      ).toBe(200);
      await page.goto(`/todo?date=${date}`);
      await expect(
        page.locator(`#day-${date} li`, { hasText: "Lab report" }),
      ).toHaveText(says, { timeout: 15_000 });
    });
  });
