import {
  type Browser,
  type BrowserContext,
  expect,
  type Locator,
  type Page,
  type TestInfo,
  test,
} from "@playwright/test";
import { SLURS } from "../src/core/moderation/words";
import {
  ChatClientFrameSchema,
  type ChatMessage,
  type ChatServerFrame,
} from "../src/core/schema";
import { scan } from "./axe";
import { keyboard } from "./phone-keyboard";
import { signInNewUser, syncPlan } from "./test-user";

// Terpsicle Chat end to end (V2.md §8): two fresh test-mode people
// in the same section, against `pnpm dev:mock`'s Worker (the
// real socket, CourseChat object and moderation service, with offline
// stand-ins for the models). Plans reach the server through sync/push, as
// they will from the sync engine.

const TERM = "202701";
const SUMMER_2026 = "202605";

/** Each project gets its own course, so parallel runs never share a room. */
function courseFor(info: TestInfo) {
  return info.project.name === "mobile"
    ? { course: "CMSC330", section: "0101" }
    : { course: "CMSC351", section: "0101" };
}

let errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

async function newPerson(
  browser: Browser,
  info: TestInfo,
): Promise<{ context: BrowserContext; page: Page }> {
  const { viewport, isMobile, hasTouch, baseURL } = info.project.use;
  const context = await browser.newContext({
    ...(viewport ? { viewport } : {}),
    ...(isMobile !== undefined ? { isMobile } : {}),
    ...(hasTouch !== undefined ? { hasTouch } : {}),
    ...(baseURL ? { baseURL } : {}),
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  return { context, page };
}

/** A room's path (~/core/chat/room-paths): `/chat/CMSC351/0101`. */
const roomUrl = (course: string, section: string) =>
  `/chat/${course}/${section}`;

/**
 * A message in the log, by its own text (a reply's quote of another message
 * doesn't count).
 */
const message = (page: Page, text: string): Locator =>
  page
    .getByRole("log")
    .getByRole("article")
    .filter({ has: page.locator("[data-message-body]", { hasText: text }) });

/**
 * Presses one of a message's actions, which show on hover with a mouse and
 * on a tap on a phone. New messages can move the list under the pointer, so
 * it tries again until the press lands.
 */
async function messageAction(item: Locator, name: string, isMobile: boolean) {
  const button = item.getByRole("button", { name, exact: true });
  await expect(async () => {
    if (!(await button.isVisible())) {
      if (isMobile) await item.locator("[data-message-body]").tap();
      else await item.hover();
    }
    await button.click({ timeout: 1_000 });
  }).toPass();
}

async function send(page: Page, text: string) {
  const field = page.getByRole("textbox", { name: /^Message|Reply/ });
  await field.fill(text);
  await field.press("Enter");
}

/** The room is drawn: its messages, or the words of one without any. */
async function roomDrawn(page: Page) {
  await expect(page.getByRole("log", { name: "Messages" })).toBeVisible();
  await expect(
    page
      .getByRole("log")
      .getByRole("paragraph")
      .or(page.getByRole("log").getByRole("article"))
      .first(),
  ).toBeVisible();
}

test("signed out, Chat says what it keeps and what classmates see", async ({
  page,
}) => {
  await page.goto("/chat");
  await expect(
    page.getByRole("heading", {
      name: "Chat rooms for your classes",
      level: 1,
    }),
  ).toBeVisible();
  await expect(
    page.getByText(/Classmates see your name from Google/),
  ).toBeVisible();
  await expect(page.getByText(/There are no profile pictures/)).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Sign in (test mode)" }),
  ).toBeVisible();
});

test("with no classes yet, find any course, read its room and join it", async ({
  page,
  isMobile,
}) => {
  // Someone new: no synced plans, so no rooms of their own.
  await page.goto("/privacy");
  const userId = `e2e${Math.random().toString(36).slice(2, 12)}`;
  const next = await page.evaluate(async (id) => {
    const response = await fetch("/api/auth/test-sign-in", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: id, return: "/chat" }),
    });
    const result: { return?: string } = await response.json();
    return result.return ?? "";
  }, userId);
  await page.goto(next);

  await expect(
    page.getByRole("heading", { name: /classes yet$/ }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "View schedule" })).toBeVisible();
  // The finder: already in the list on a desktop, and brought in on a phone.
  const box = page.getByRole("searchbox", { name: "Find a course's chat" });
  const find = page.getByRole("button", { name: "Find a course" });
  if (isMobile) {
    await find.click();
    await expect(box).toBeFocused();
  } else await expect(find).toHaveCount(0);
  await box.fill("cmsc131");
  await expect(
    page.getByRole("list", { name: "Courses" }).getByRole("button").first(),
  ).toContainText("CMSC131");
  await box.press("Enter");

  await expect(page).toHaveURL(
    (url) => url.pathname === "/chat/CMSC131/everyone",
  );
  // Not yours yet: one bar says so where you'd write, and Join swaps it for
  // the field, in the same place.
  const bar = page.getByRole("region", { name: "Join this room" });
  await expect(bar).toContainText("You're reading CMSC131 · Everyone");
  const field = page.getByRole("textbox", { name: /^Message CMSC131/ });
  await expect(field).toHaveCount(0);
  const before = await bar.boundingBox();
  await bar.getByRole("button", { name: "Join" }).click();
  await expect(field).toBeFocused();
  await expect(bar).toHaveCount(0);
  const after = await field.locator("xpath=ancestor::div[2]").boundingBox();
  expect(after).toEqual(before);
});

test("on a phone, a room's bar is the page's only one, and a keyboard's window goes to the messages", {
  tag: "@critical",
}, async ({ page, isMobile }) => {
  test.skip(!isMobile, "a desktop's room sits beside the list, under the bar");
  await page.setViewportSize({ width: 390, height: 664 });
  await signInNewUser(page, "/chat/CMSC131/everyone");
  await page.goto("/chat/CMSC131/everyone");
  await page
    .getByRole("region", { name: "Join this room" })
    .getByRole("button", { name: "Join" })
    .click({ timeout: 15_000 });
  const field = page.getByRole("textbox", { name: /^Message/ });
  const log = page.getByRole("log", { name: "Messages" });
  // The posting note, there until a first post.
  const rules = page.getByText("Your name is on everything you post here");
  const allowed = page.getByRole("button", { name: "What's allowed" });
  await expect(log).toBeVisible();
  // One 48px bar, from the top of the screen.
  await expect(page.locator('[data-slot="app-bar"]')).toBeHidden();
  expect((await log.boundingBox())?.y).toBe(48);
  const back = page.getByRole("link", { name: "Back to Your classes" });
  // At rest once the account's settings say you haven't posted before.
  await expect(rules).toBeVisible({ timeout: 15_000 });
  const resting = (await field.boundingBox())?.y;

  // What a keyboard leaves of that window. Joining put you in the field.
  await field.focus();
  await keyboard(page, 664 - 373);
  await expect(rules).toBeHidden();
  await expect(allowed).toBeHidden();
  await expect
    .poll(async () => (await log.boundingBox())?.height)
    .toBeGreaterThanOrEqual(220);
  // The room is pinned to what's visible: no page for a phone's browser to
  // scroll to the field, which on iOS took the bar and Back off the top.
  await page.evaluate(() => window.scrollTo(0, 310));
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  expect((await back.boundingBox())?.y).toBeGreaterThanOrEqual(0);
  const box = await field.boundingBox();
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(373);
  // The composer sits on the keyboard: who's typing waits over the field,
  // not in a line of paper under it.
  expect(373 - ((box?.y ?? 0) + (box?.height ?? 0))).toBeLessThanOrEqual(16);

  // Android's Back puts the keyboard away and leaves the field focused:
  // the room is as it rested, the composer where it was.
  await keyboard(page, 0);
  await expect(rules).toBeVisible();
  await expect.poll(async () => (await field.boundingBox())?.y).toBe(resting);
  await keyboard(page, 664 - 373);
  await expect(rules).toBeHidden();

  // Done writing, they're back; the rules were in Options all along.
  await field.blur();
  await keyboard(page, 0);
  await expect(rules).toBeVisible();
  await expect(allowed).toBeVisible();
  // And the composer is back exactly where it rested.
  expect((await field.boundingBox())?.y).toBe(resting);
  // Back at the list, so is the frame's bar.
  await back.click();
  await expect(page.locator('[data-slot="app-bar"]')).toBeVisible();
});

test("six lines you're writing show whole on a phone, a seventh scrolls, and they're there after a look at the list", {
  tag: "@critical",
}, async ({ page }) => {
  // The sixth was cut by 4px: the field's height left out its phone padding.
  await page.setViewportSize({ width: 390, height: 844 });
  await signInNewUser(page, "/chat/CMSC131/everyone");
  await page.goto("/chat/CMSC131/everyone");
  const join = page
    .getByRole("region", { name: "Join this room" })
    .getByRole("button", { name: "Join" });
  // The room's first load on a cold dev server.
  await join.click({ timeout: 15_000 });
  const field = page.getByRole("textbox", { name: /^Message/ });
  const hidden = () =>
    field.evaluate((el) => Math.max(0, el.scrollHeight - el.clientHeight));
  const lines = (n: number) =>
    Array.from({ length: n }, (_, i) => `line ${i + 1}`).join("\n");
  await field.fill(lines(6));
  expect(await hidden()).toBe(0);
  await field.fill(lines(7));
  expect(await hidden()).toBe(24);
  // Not sent, not lost: back from the list, it's where it was left.
  await page.getByRole("link", { name: "Back to Your classes" }).click();
  await expect(field).toHaveCount(0);
  await page
    .getByRole("navigation", { name: "Rooms" })
    .getByRole("button", { name: /^Everyone/ })
    .click();
  await expect(field).toHaveValue(lines(7));
});

test("on a phone, one message's tools show at a time, and acting, a tap elsewhere in the log or the field puts them away", async ({
  page,
  isMobile,
}, info) => {
  test.skip(!isMobile, "a desktop's tools come on hover, for one at a time");
  await signInNewUser(page, "/chat/CMSC131/everyone");
  await page.goto("/chat/CMSC131/everyone");
  await page
    .getByRole("region", { name: "Join this room" })
    .getByRole("button", { name: "Join" })
    .click({ timeout: 15_000 });
  const tag = `${info.project.name}-${Date.now().toString(36)}`;
  const first = message(page, `Anyone at the review? ${tag}`);
  const second = message(page, `On my way ${tag}`);
  await send(page, `Anyone at the review? ${tag}`);
  await send(page, `On my way ${tag}`);
  await expect(second).toBeVisible();
  const tools = (item: Locator) =>
    item.getByRole("button", { name: "Reply", exact: true });
  // A tap on its words; a message just sent has no tools until the server
  // has it, so it tries again until they're up.
  const show = (item: Locator) =>
    expect(async () => {
      if (!(await tools(item).isVisible()))
        await item.locator("[data-message-body]").tap();
      await expect(tools(item)).toBeVisible({ timeout: 1_000 });
    }).toPass();

  await show(first);
  // Another's come up in their place.
  await show(second);
  await expect(tools(first)).toBeHidden();
  // Acting on it puts them away.
  await tools(second).tap();
  await expect(page.getByTestId("replying-to")).toBeVisible();
  await expect(tools(second)).toBeHidden();
  // So does a tap elsewhere in the log.
  await show(first);
  await page
    .getByRole("log", { name: "Messages" })
    .getByText("Today", { exact: true })
    .last()
    .tap();
  await expect(tools(first)).toBeHidden();
  // And one on the field.
  await show(first);
  await page.getByRole("textbox", { name: /^Message|Reply/ }).tap();
  await expect(tools(first)).toBeHidden();
});

test(
  "two classmates talk in their section's room",
  {
    tag: "@critical",
  },
  async ({ page, browser, isMobile }, info) => {
    // Two people, a live socket and moderation: longer than most specs.
    test.slow();
    // A course no other test writes in: "E2E is typing…" is "E2E and E2E are
    // typing…" with someone from another test in the room.
    const course = isMobile ? "PHIL140" : "MATH240";
    const section = "0101";
    const tag = `${info.project.name}-${Date.now().toString(36)}`;
    await signInNewUser(page, "/chat");
    await syncPlan(page, "tstudent", [course]);
    const classmate = await newPerson(browser, info);
    await signInNewUser(classmate.page, "/chat");
    await syncPlan(classmate.page, "tclassmate", [course]);

    // The list: your classes, grouped by course, with your rooms. A fresh
    // account's first list is several round trips in a row (the session, the
    // synced plans, unread counts, the term's manifest, then the course's
    // department file), which
    // on a busy CI dev server can take longer than one expect's 5 seconds.
    await page.goto("/chat");
    const rooms = page.getByRole("navigation", { name: "Rooms" });
    await expect(
      rooms.getByRole("listitem").filter({ hasText: course }),
    ).toBeVisible({ timeout: 15_000 });
    await rooms
      .getByRole("listitem")
      .filter({ hasText: course })
      .getByRole("button", { name: `Section ${section}` })
      .click();
    // A room is a path now, a prettier link.
    await expect(page).toHaveURL(new RegExp(`/chat/${course}/${section}$`));
    await roomDrawn(page);

    // tstudent writes; it shows at once, then for everyone once it's checked.
    const first = `Anyone want to study for the midterm? ${tag}`;
    await send(page, first);
    await expect(message(page, first)).toBeVisible();
    // Who came shows over it, grouped on one quiet line (an empty room names
    // them in its heading instead).
    await expect(
      page.getByRole("log").locator("[data-join-line]").first(),
    ).toContainText("joined");
    // Messages are what this page is for, so they're the reading size, not
    // a row's 14px: the words, who wrote them, and what you write back.
    const item = message(page, first);
    for (const text of [
      item.locator("[data-message-body]"),
      item.getByText(/^E2E/).first(),
      page.getByRole("textbox", { name: /^Message/ }),
    ]) {
      await expect(text).toHaveCSS("font-size", "16px");
      await expect(text).toHaveCSS("line-height", "24px");
    }
    await expect(item.locator("time")).toHaveCSS("font-size", "12px");
    // Nothing says it's being checked: it just looks sent.
    await expect(message(page, first).getByTestId("held-note")).toHaveCount(0);
    await expect(message(page, first).getByText(/checking/i)).toHaveCount(0);
    // The list's second line is the room's newest message, not a summary.
    if (!isMobile)
      await expect(
        page
          .getByRole("navigation", { name: "Rooms" })
          .locator(`[data-room-row="${TERM}:${course}:${section}"]`),
      ).toContainText(`You: ${first}`);

    await classmate.page.goto(roomUrl(course, section));
    await roomDrawn(classmate.page);
    await expect(message(classmate.page, first)).toBeVisible();

    // Typing shows on the other side, then a reaction arrives live.
    // The room's messages can be in before its socket is, and what's typed
    // till then goes nowhere: they keep typing, as a person would.
    const composing = classmate.page.getByRole("textbox", { name: /^Message/ });
    await expect(async () => {
      await composing.pressSequentially("me", { delay: 50 });
      await expect(page.getByText("E2E is typing…")).toBeVisible({
        timeout: 1_000,
      });
    }).toPass({ timeout: 5_000 });
    await composing.fill("");

    const theirs = message(classmate.page, first);
    await messageAction(theirs, "React", isMobile);
    // The picker opens on "Frequently used", which starts with 👍.
    await classmate.page
      .getByRole("dialog", { name: "Add a reaction" })
      .getByRole("option", { name: "Thumbs up", exact: true })
      .first()
      .click();
    await expect(
      message(page, first).getByRole("button", { name: "👍, 1 reaction" }),
    ).toBeVisible();

    // A reply goes in the room's stream with a quote of the message it
    // answers, on both sides.
    await messageAction(theirs, "Reply", isMobile);
    await expect(classmate.page.getByTestId("replying-to")).toContainText(
      "Replying to",
    );
    const reply = `Me! Library at 6? ${tag}`;
    const theirField = classmate.page.getByRole("textbox", { name: /^Reply/ });
    await theirField.fill(reply);
    const typing = page.getByText("E2E is typing…");
    await expect(typing).toBeVisible();
    await theirField.press("Enter");
    await expect(classmate.page.getByTestId("replying-to")).toHaveCount(0);
    // Their message landing ends their typing, not a clock some seconds on.
    await expect(message(page, reply)).toBeVisible();
    await expect(typing).toHaveCount(0, { timeout: 1_000 });
    for (const side of [page, classmate.page]) {
      await expect(
        message(side, reply).getByRole("button", {
          name: /^Jump to .+'s message: Anyone want to study/,
        }),
      ).toBeVisible();
    }
    // The quote jumps to the original.
    await message(page, reply)
      .getByRole("button", { name: /^Jump to .+'s message: Anyone want/ })
      .click();
    await expect(message(page, first)).toBeFocused();

    // Edit with undo, then delete with undo.
    const mine = message(page, first);
    await messageAction(mine, "More", isMobile);
    await page.getByRole("menuitem", { name: "Edit" }).click();
    const edited = `Anyone want to study for the final? ${tag}`;
    const editing = page.getByRole("textbox", { name: "Edit your message" });
    // Editing doesn't resize the words.
    await expect(editing).toHaveCSS("font-size", "16px");
    await expect(editing).toHaveCSS("line-height", "24px");
    await editing.fill(edited);
    await editing.press("Enter");
    await expect(message(page, edited).getByText("(edited)")).toBeVisible();
    await expect(message(classmate.page, edited)).toBeVisible();

    const again = message(page, edited);
    await messageAction(again, "More", isMobile);
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await expect(message(page, edited)).toHaveCount(0);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(message(page, edited)).toBeVisible();

    // Deleted for real, it leaves a tombstone for everyone: the record stays,
    // the words don't.
    const id = await message(page, edited).getAttribute("data-message-id");
    await messageAction(message(page, edited), "More", isMobile);
    await page.getByRole("menuitem", { name: "Delete" }).click();
    // On a phone the menu is a sheet, so Delete sat at the bottom, where the
    // toast now slides up under the test's mouse, which a phone doesn't
    // have: hovered, the toast would wait forever.
    if (isMobile) await page.mouse.move(0, 0);
    // The same message, by its id: sent once Undo runs out.
    const tombstone = (p: Page) =>
      p.getByRole("log").locator(`[data-message-id="${id}"]`);
    await expect(tombstone(classmate.page)).toContainText(
      "Message deleted by author",
      { timeout: 20_000 },
    );
    await expect(message(classmate.page, edited)).toHaveCount(0);
    await expect(tombstone(page)).toContainText("Message deleted by author");

    // Muting is in the room's Options, and its header says so (local runs
    // may find it muted already), with no dialogs anywhere.
    const inRoom = page.getByRole("region", {
      name: `${course} · Section ${section}`,
    });
    const saysMuted = inRoom.getByText(/ · Muted$/);
    const wasMuted = await saysMuted.isVisible();
    await inRoom.getByRole("button", { name: "Options" }).click();
    // Room for a line of who's in it, however short its rows are.
    if (!isMobile)
      await expect
        .poll(async () => (await page.getByRole("menu").boundingBox())?.width)
        .toBe(240);
    await page
      .getByRole("menuitem", {
        name: wasMuted ? "Unmute this room" : "Mute this room",
      })
      .click();
    await expect(saysMuted).toHaveCount(wasMuted ? 0 : 1);
    // And the list marks a muted room with its bell.
    if (!isMobile)
      await expect(
        page
          .getByRole("navigation", { name: "Rooms" })
          .locator(`[data-room-row="${TERM}:${course}:${section}"]`)
          .getByLabel("Muted"),
      ).toHaveCount(wasMuted ? 0 : 1);

    await classmate.context.close();
  },
);

test("answers get a nudge, what isn't posted stays with its author, and a report hides a message for its reporter", async ({
  page,
  browser,
  isMobile,
}, info) => {
  // Two people, a live socket and moderation: longer than most specs.
  test.slow();
  const { course, section } = courseFor(info);
  const tag = `${info.project.name}-${Date.now().toString(36)}`;
  await signInNewUser(page, roomUrl(course, section));
  await syncPlan(page, "tstudent");
  const classmate = await newPerson(browser, info);
  await signInNewUser(classmate.page, roomUrl(course, section));
  await syncPlan(classmate.page, "tclassmate");
  await page.reload();
  await classmate.page.reload();
  await roomDrawn(page);
  await roomDrawn(classmate.page);

  // Answers to graded work get a gentle nudge in the composer, once, and
  // still send: classmates see them, and nothing marks them as checked.
  const answers = `here are the answers to hw 3 ${tag}`;
  const field = page.getByRole("textbox", { name: /^Message/ });
  await field.fill(answers);
  const nudge = page.getByText(/reads like answers to graded work/);
  await expect(nudge).toBeVisible();
  await field.press("Enter");
  await expect(nudge).toHaveCount(0);
  await expect(message(classmate.page, answers)).toBeVisible();
  await expect(message(page, answers).getByTestId("held-note")).toHaveCount(0);
  await field.fill(`here are the answers to hw 4 ${tag}`);
  await expect(nudge).toHaveCount(0);
  await field.fill("");

  // A slur isn't posted: tinted yellow with one plain line, for its author
  // only. Nothing waits for a person.
  const filtered = `nobody asked you, ${SLURS[0]} ${tag}`;
  await send(page, filtered);
  await expect(
    message(page, filtered).getByText(
      "Not posted: it looks like it isn't allowed in Chat.",
    ),
  ).toBeVisible();
  await expect(message(page, filtered)).toHaveAttribute("data-held", "");

  // A classmate never sees it; they see the next one, and report it.
  const later = `meet me behind the library ${tag}`;
  await send(page, later);
  await expect(message(classmate.page, later)).toBeVisible();
  await expect(message(classmate.page, filtered)).toHaveCount(0);

  // One choice of reason, abuse only, and it's gone for them, with Undo.
  const report = async () => {
    await messageAction(message(classmate.page, later), "More", isMobile);
    await classmate.page.getByRole("menuitem", { name: "Report" }).click();
    await expect(
      classmate.page.getByRole("menuitem", { name: /graded work|off-topic/i }),
    ).toHaveCount(0);
    await classmate.page.getByRole("menuitem", { name: "A threat" }).click();
    await expect(
      classmate.page.getByText("Reported. It's hidden for you."),
    ).toBeVisible();
    await expect(message(classmate.page, later)).toHaveCount(0);
  };
  await report();
  // One report never takes it down: its author still has it, as sent.
  await expect(message(page, later)).toBeVisible();
  await expect(message(page, later).getByTestId("held-note")).toHaveCount(0);
  // Undo brings it back.
  await classmate.page.getByRole("button", { name: "Undo" }).click();
  await expect(message(classmate.page, later)).toBeVisible();
  // Reported for good, it stays hidden for them after a reload.
  await report();
  await classmate.page.reload();
  // A cold load of the room in dev can take a while on a phone.
  await expect(
    message(classmate.page, `here are the answers to hw 3 ${tag}`),
  ).toBeVisible({ timeout: 15_000 });
  await expect(message(classmate.page, later)).toHaveCount(0);

  // Talk of self-harm is posted like anything else, and its writer alone
  // sees one quiet line saying where to get help.
  const hard = `honestly thinking about ending it after finals ${tag}`;
  await send(page, hard);
  await expect(message(classmate.page, hard)).toBeVisible();
  await expect(message(page, hard).getByTestId("help-line")).toContainText(
    "call or text 988",
  );
  await expect(message(page, hard)).not.toHaveAttribute("data-held", "");
  await expect(
    message(classmate.page, hard).getByTestId("help-line"),
  ).toHaveCount(0);
  await expect(
    classmate.page.getByRole("status").filter({ hasText: "988" }),
  ).toHaveCount(0);

  await classmate.context.close();
});

// In full Chromium, not Playwright's default headless binary (the shell CI
// and a local run use): the shell has no notifications, and its permission
// reads "denied" from the start, so the ask after an ordinary post never
// showed (as e2e/push-ask.spec.ts). `channel` can't be set for one test in
// a file, so this one launches its own browser, at its project's size.
test("the help line: said once, politely, with focus left where it was; the Lifeline link works from the keyboard; no ask for notifications under it", async ({
  playwright,
  baseURL,
  viewport,
  isMobile,
  hasTouch,
}, info) => {
  test.slow();
  const browser = await playwright.chromium.launch({ channel: "chromium" });
  const context = await browser.newContext({
    baseURL,
    viewport,
    isMobile,
    hasTouch,
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  const { course, section } = courseFor(info);
  const tag = `${info.project.name}-${Date.now().toString(36)}`;
  await signInNewUser(page, roomUrl(course, section));
  await syncPlan(page, "tstudent");
  await page.reload();
  await roomDrawn(page);
  const field = page.getByRole("textbox", { name: /^Message/ });
  const askCard = page.getByText("Hear back when someone answers?");

  // Your first post, the moment Chat would ask about notifications. It
  // earned the help line, so it doesn't.
  const hard = `honestly thinking about ending it after finals ${tag}`;
  await field.fill(hard);
  await field.press("Enter");
  const line = message(page, hard).getByTestId("help-line");
  await expect(line).toContainText(
    "in the US you can call or text 988, the Suicide & Crisis Lifeline, any time",
  );
  // The room's status line says it, politely; the line itself stays quiet
  // in the log, and the field you typed in keeps focus.
  const status = page
    .getByRole("status")
    .filter({ hasText: "call or text 988" });
  await expect(status).toHaveCount(1);
  await expect(line).toHaveAttribute("aria-live", "off");
  await expect(field).toBeFocused();
  await page.waitForTimeout(1_500);
  await expect(askCard).toHaveCount(0);

  // More of the same in this stretch: no second line, and still no ask.
  const again = `still thinking about ending it ${tag}`;
  await field.fill(again);
  await field.press("Enter");
  await expect(message(page, again)).toBeVisible();
  // An ordinary post after it asks as usual, and since frames arrive in
  // order, the one before has been handled by then.
  // A phone's keyboard leaves no room for it: once you're done writing.
  if (isMobile) await keyboard(page, 300);
  await field.fill(`see you at office hours ${tag}`);
  await field.press("Enter");
  if (isMobile) {
    await expect(askCard).toBeAttached({ timeout: 15_000 });
    await expect(askCard).toBeHidden();
    await field.blur();
    await keyboard(page, 0);
  }
  await expect(askCard).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("help-line")).toHaveCount(1);

  // Contrast and the rest, in both themes.
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await scan(page, `the help line (${colorScheme})`);
  }
  await page.emulateMedia({ colorScheme: "light" });

  // The Lifeline link from the keyboard: focusable, says where it goes, and
  // Enter opens it in a new tab (answered here: e2e stays offline).
  await page
    .context()
    .route("https://988lifeline.org/**", (route) =>
      route.fulfill({ contentType: "text/html", body: "<title>988</title>" }),
    );
  const lifeline = line.getByRole("link", {
    name: "Suicide & Crisis Lifeline",
  });
  await lifeline.focus();
  await expect(lifeline).toBeFocused();
  await expect(
    page.getByText("Open 988lifeline.org in a new tab"),
  ).toBeVisible();
  const opened = page.waitForEvent("popup");
  await page.keyboard.press("Enter");
  const tab = await opened;
  expect(tab.url()).toBe("https://988lifeline.org/");
  await tab.close();
  await browser.close();
});

// The course is what tells one room from the next ("Everyone" is in every
// class), so its heading is the strongest line of its group, and its rooms'
// names start at its code, past its dot (the owner, 2026-12-21: the list's
// quiet course labels over loud, repeated room names "tripped me up").
test("a class's heading outweighs its rooms, whose names start at its code", async ({
  page,
}) => {
  await signInNewUser(page, "/chat");
  await syncPlan(page, "tstudent");
  await page.reload();
  const list = page.getByRole("list", { name: "Your classes" });
  await expectClassHierarchy(list);
});

test("between fall and spring, someone with only a Spring class has its rooms, not a winter's", async ({
  page,
}, info) => {
  const { course } = courseFor(info);
  // December 22: Fall's rooms are read-only, and Testudo lists Winter 2027
  // too, which starts first. They have no winter class.
  await page.clock.setFixedTime(new Date("2026-12-22T17:00:00Z"));
  // Published data over HTTP, so the list of terms can be changed.
  await page.addInitScript(() =>
    localStorage.setItem("terpsicle:mock-data", "http"),
  );
  await page.route("**/data/catalog/terms.json*", async (route) => {
    const response = await route.fetch();
    const file = await response.json();
    file.terms.unshift({
      ...file.terms[0],
      id: "202612",
      name: "Winter 2027",
      season: "winter",
    });
    await route.fulfill({ response, json: file });
  });
  await signInNewUser(page, "/chat");
  await syncPlan(page, "tstudent");
  await page.reload();
  const list = page.getByRole("list", { name: "Your classes" });
  await expect(
    list.getByRole("heading", { name: new RegExp(`^${course}`) }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(list.locator("[data-room-row]").first()).toBeVisible();
});

async function expectClassHierarchy(list: Locator) {
  await expect(list.locator("[data-room-row]").first()).toBeVisible({
    timeout: 15_000,
  });
  const groups = await list.evaluate((el) => {
    const left = (node: Element) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      return range.getBoundingClientRect().left;
    };
    return [...el.querySelectorAll(":scope > li")].map((group) => {
      const code = group.querySelector("h3 .ident");
      const dot = group.querySelector("h3 [data-course-dot]");
      if (!code || !dot) return null;
      const style = getComputedStyle(code);
      return {
        code: code.textContent,
        codeLeft: left(code),
        codeWeight: Number(style.fontWeight),
        codeSize: Number.parseFloat(style.fontSize),
        dotRight: dot.getBoundingClientRect().right,
        rooms: [...group.querySelectorAll("[data-room-row] button")].map(
          (name) => {
            const s = getComputedStyle(name);
            return {
              left: left(name),
              weight: Number(s.fontWeight),
              size: Number.parseFloat(s.fontSize),
            };
          },
        ),
      };
    });
  });
  expect(groups.length).toBeGreaterThan(1);
  for (const group of groups) {
    expect(group, "every class has a heading with its dot").not.toBeNull();
    if (!group) continue;
    expect(group.rooms.length, group.code ?? "").toBeGreaterThan(0);
    // The dot hangs before the code; nothing of a room sits under it.
    expect(group.dotRight).toBeLessThan(group.codeLeft);
    for (const room of group.rooms) {
      expect(Math.abs(room.left - group.codeLeft)).toBeLessThanOrEqual(1);
      expect(room.weight).toBeLessThan(group.codeWeight);
      expect(room.size).toBeLessThanOrEqual(group.codeSize);
    }
  }
}

// Review round 15: a room's tooltip sat beside its name, over the right
// 14px of its own row, at 768 and 1280. A tooltip never lies over its own
// trigger (6px off it), and a row's one control is the row; nor over
// another room's row.
for (const width of [768, 1280])
  test(`a room's tooltip is 6px off its row and over no other, at ${width}px`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "the list beside the room");
    test.slow();
    await page.setViewportSize({ width, height: 900 });
    await signInNewUser(page, "/chat");
    await syncPlan(page, "tstudent");
    await page.reload();
    const list = page.getByRole("list", { name: "Your classes" });
    await expect(list.locator("[data-room-row]").first()).toBeVisible({
      timeout: 15_000,
    });
    // A professor's rooms: the others' names say it all, so they have none.
    const rows = list.locator('[data-room-row*=":P:"]');
    expect(await rows.count()).toBeGreaterThan(0);
    const tip = page.getByRole("tooltip");
    const bad: string[] = [];
    for (let i = 0; i < Math.min(await rows.count(), 6); i++) {
      const row = rows.nth(i);
      await page.mouse.move(width - 10, 890);
      await expect(tip).toHaveCount(0);
      const name = row.getByRole("button").first();
      const box = await name.boundingBox();
      if (!box) continue;
      await page.mouse.move(box.x + 8, box.y + box.height / 2);
      await expect(tip).toBeVisible();
      await page.waitForTimeout(150);
      const look = await row.evaluate((el) => {
        const t = document
          .querySelector("[role=tooltip]")
          ?.getBoundingClientRect();
        if (!t) return null;
        const r = el.getBoundingClientRect();
        const gap = Math.max(
          r.top - t.bottom,
          t.top - r.bottom,
          r.left - t.right,
          t.left - r.right,
        );
        const over = [
          ...(el.closest("ul")?.querySelectorAll("[data-room-row]") ?? []),
        ]
          .filter((o) => o !== el)
          .filter((o) => {
            const b = o.getBoundingClientRect();
            return (
              Math.min(t.right, b.right) - Math.max(t.left, b.left) > 0.5 &&
              Math.min(t.bottom, b.bottom) - Math.max(t.top, b.top) > 0.5
            );
          }).length;
        return {
          gap: Math.round(gap * 10) / 10,
          over,
          room: el.getAttribute("data-room-row"),
        };
      });
      if (!look) continue;
      if (look.gap < 5.5 || look.over > 0) bad.push(JSON.stringify(look));
    }
    expect(bad).toEqual([]);
  });

test("course details in the scheduler lead to the course's chat", async ({
  page,
  isMobile,
}, info) => {
  // The scheduler, then Chat: two cold page loads in dev.
  test.slow();
  const { course } = courseFor(info);
  await signInNewUser(page, "/schedule");
  await page.goto(`/schedule?term=${TERM}&course=${course}`);
  const join = page.getByRole("link", {
    name: new RegExp(`^Join ${course} chat`),
  });
  // Loaded on demand, the first time course details opens.
  await expect(join).toBeVisible({ timeout: 15_000 });
  // A phone's drawer rests at peek on arrival, a link to a course included
  // (docs/decisions.md, "The phone workbench: arrive at peek"): its row
  // raises it, as a person would, to where the details' Join is.
  if (isMobile) {
    await page.locator("[data-drawer-peek]").tap();
    await expect(page.locator("[data-workbench-drawer]")).not.toHaveAttribute(
      "data-snap",
      "peek",
    );
  }
  await join.click();
  await expect(page).toHaveURL(/\/chat/);
  await expect(page.getByRole("log", { name: "Messages" })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/chat/${course}/everyone$`));
});

test("the list updates live for rooms other than the open one, in this course and others", async ({
  page,
  browser,
  isMobile,
}, info) => {
  test.slow();
  const { course, section } = courseFor(info);
  const other = course === "CMSC351" ? "CMSC330" : "CMSC351";
  const tag = `${info.project.name}-live-${Date.now().toString(36)}`;
  await signInNewUser(page, "/chat");
  await syncPlan(page, "tstudent");
  const classmate = await newPerson(browser, info);
  await signInNewUser(classmate.page, "/chat");
  await syncPlan(classmate.page, "tclassmate");

  // Room A open: the student's section room.
  await page.goto(roomUrl(course, section));
  await roomDrawn(page);
  // By element, not role: on a phone the list is under the room, hidden.
  const row = (room: string) =>
    page.locator(`nav[aria-label="Rooms"] [data-room-row="${room}"]`);
  // The list has its rows before anything is said.
  await expect(row(`${TERM}:${other}`)).toBeAttached({ timeout: 15_000 });

  // Room B, in the same course, and a room in another course: the classmate
  // writes in both.
  const inCourse = `same course ${tag}`;
  const elsewhere = `other course ${tag}`;
  await classmate.page.goto(`/chat/${course}/everyone`);
  await roomDrawn(classmate.page);
  await send(classmate.page, inCourse);
  await classmate.page.goto(`/chat/${other}/everyone`);
  await roomDrawn(classmate.page);
  await send(classmate.page, elsewhere);

  // Back to the list on a phone, which stayed live under the room.
  if (isMobile) await page.getByRole("link", { name: "Your classes" }).tap();
  // Well inside the list's minute-long poll: the sockets said so.
  for (const [room, text] of [
    [`${TERM}:${course}`, inCourse],
    [`${TERM}:${other}`, elsewhere],
  ] as const) {
    await expect(row(room)).toContainText(`E2E: ${text}`, {
      timeout: 15_000,
    });
    await expect(row(room).locator("[data-unread-mark]")).toBeVisible();
  }
  // Unread names must also stay lighter than their class, regardless of
  // which rooms happened to have messages when the other test ran.
  await expectClassHierarchy(page.getByRole("list", { name: "Your classes" }));
  await classmate.context.close();
});

test("an older link, with the room in its search params, goes to the room's path", async ({
  page,
}, info) => {
  const { course, section } = courseFor(info);
  await signInNewUser(page, "/chat");
  await page.goto(
    `/chat?term=${TERM}&course=${course}&room=${TERM}:${course}:${section}`,
  );
  await expect(page).toHaveURL(new RegExp(`/chat/${course}/${section}$`));
  await expect(
    page.getByRole("region", { name: `${course} · Section ${section}` }),
  ).toBeVisible({ timeout: 15_000 });
  // A course on its own is its room for everyone.
  await page.goto(`/chat/${course}`);
  await expect(page).toHaveURL(new RegExp(`/chat/${course}/everyone$`));
});

test("a course from a term that isn't Chat's has no Join, and the server won't join one", async ({
  page,
}, info) => {
  test.slow();
  const { course } = courseFor(info);
  // The mock's Summer 2026 is archived: its rooms are read-only, so it's
  // never Chat's term (Spring 2027 is), in the browser or on the server.
  await signInNewUser(page, "/schedule");
  await page.goto(`/schedule?term=${SUMMER_2026}&course=${course}`);
  await expect(page.getByTestId("course-facts")).toBeVisible({
    timeout: 15_000,
  });
  await expect(
    page.getByRole("link", { name: new RegExp(`^Join ${course} chat`) }),
  ).toHaveCount(0);

  const origin = new URL(page.url()).origin;
  const response = await page.request.post("/api/chat/follow", {
    headers: { Origin: origin, "Sec-Fetch-Site": "same-origin" },
    data: { termId: SUMMER_2026, courseCode: course },
  });
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ status: "other-term" });
});

/** Opens a long room: the real socket, with 100 messages in place of its own. */
async function openLongRoom(
  page: Page,
  /** Only its newest two messages, which fit; and what's after its path. */
  { short = false, at = "" }: { short?: boolean; at?: string } = {},
) {
  const course = "GEOL204";
  const room = `${TERM}:${course}:0101`;
  await signInNewUser(page, "/chat");
  await syncPlan(page, "tstudent", [course]);
  // The real socket, with a long room's pages in place of this one's.
  const start = Date.now() - 86_400_000;
  const message = (n: number): ChatMessage => ({
    id: `long${String(n).padStart(4, "0")}`,
    room,
    author: { directoryId: "tlong", name: "Long Room" },
    text: `Message ${n} ${"goes on for a while ".repeat(n % 7)}`.trim(),
    createdAt: new Date(start + n * 600_000).toISOString(),
    editedAt: null,
    replyTo: null,
    replyPreview: null,
    reactions: {},
    moderation: { state: "visible" },
    deleted: false,
  });
  let arrive: (text: string) => void = () => {};
  let arrived = 0;
  /** How far the page has said it's read, newest last. */
  const read: string[] = [];
  await page.routeWebSocket(/\/api\/chat\/socket/, (ws) => {
    const server = ws.connectToServer();
    arrive = (text) =>
      ws.send(
        JSON.stringify({
          type: "message",
          message: {
            ...message(100 + arrived++),
            text,
            createdAt: new Date().toISOString(),
          },
          fresh: true,
        } satisfies ChatServerFrame),
      );
    ws.onMessage((data) => {
      if (data === "ping") return server.send(data);
      const frame = ChatClientFrameSchema.parse(JSON.parse(String(data)));
      if (frame.type === "read") read.push(frame.upTo);
      if (frame.type !== "history") return server.send(data);
      const from = short ? 98 : frame.before === null ? 50 : 0;
      ws.send(
        JSON.stringify({
          type: "page",
          req: frame.req,
          room,
          messages: Array.from({ length: short ? 2 : 50 }, (_, i) =>
            message(from + i),
          ),
          more: !short && frame.before === null,
        } satisfies ChatServerFrame),
      );
    });
  });
  await page.goto(`${roomUrl(course, "0101")}${at}`);
  const log = page.getByRole("log", { name: "Messages" });
  await expect(log.getByText(/^Message 99/)).toBeVisible({ timeout: 15_000 });
  return { log, read, arrive: (text: string) => arrive(text) };
}

/** Scrolls the log, and waits until the page has heard. */
const scrollLog = (log: Locator, by: number) =>
  log.evaluate(
    (el, top) =>
      new Promise<void>((done) => {
        el.addEventListener("scroll", () => done(), { once: true });
        el.scrollBy(0, top);
      }),
    by,
  );

// Where the button is whole, and where it's half off the top: browsers that
// keep your place themselves do it in one and not the other.
for (const [where, top] of [
  ["at the top", 0],
  ["a little below it", 60],
] as const) {
  test(`loading older messages leaves the one you're reading where it is, ${where}`, async ({
    page,
  }) => {
    const { log } = await openLongRoom(page);
    const reading = log.locator('[data-message-id="long0052"]');
    const older = log.getByRole("button", { name: "Load older messages" });
    const at = async () => Math.round((await reading.boundingBox())?.y ?? -1);
    await expect(async () => {
      await log.evaluate((el, y) => {
        el.scrollTop = y;
      }, top);
      expect(await log.evaluate((el) => el.scrollTop)).toBe(top);
    }).toPass();
    const before = await at();
    await older.evaluate((el: HTMLElement) => el.click());
    await expect(older).toHaveCount(0);
    // Its place a few frames on, once the browser has had its say.
    await log.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => requestAnimationFrame(done)),
          ),
        ),
    );
    expect(Math.abs((await at()) - before)).toBeLessThanOrEqual(1);
  });
}

test("a link into a room that fits on screen leaves you at the newest, reading what comes in", async ({
  page,
}) => {
  const { log, read, arrive } = await openLongRoom(page, {
    short: true,
    at: "?message=long0098",
  });
  await expect(log.locator('[data-message-id="long0098"]')).toBeFocused();
  await expect.poll(() => read.at(-1)).toBe("long0099");
  arrive("one more after the link");
  await expect(log.getByText("one more after the link")).toBeInViewport({
    ratio: 1,
  });
  await expect.poll(() => read.at(-1)).toBe("long0100");
  await expect(page.getByRole("button", { name: "New messages" })).toHaveCount(
    0,
  );
});

test("a message coming in doesn't move the menu you have open", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "a phone's menu is a sheet, which the list can't move");
  const { log, read, arrive } = await openLongRoom(page);
  await messageAction(
    log.locator('[data-message-id="long0099"]'),
    "More",
    isMobile,
  );
  const report = page.getByRole("menuitem", { name: "Report" });
  await report.click();
  const threat = page.getByRole("menuitem", { name: "A threat" });
  await expect(threat).toBeVisible();
  const before = await report.boundingBox();
  arrive("one more while you choose");
  const latest = log.getByText("one more while you choose");
  await expect(latest).toBeAttached();
  await expect(latest).not.toBeInViewport({ ratio: 1 });
  expect(await report.boundingBox()).toEqual(before);
  await expect(threat).toBeVisible();
  // It's below what's on screen, so it isn't read, nor by a nudge of the wheel.
  await scrollLog(log, -4);
  expect(read).not.toContain("long0100");
  // Closed, the list catches up, and it is.
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(latest).toBeInViewport({ ratio: 1 });
  await expect.poll(() => read.at(-1)).toBe("long0100");
});

test("scrolling away with a menu open still says a message came in", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "a phone's menu is a sheet, over the whole list");
  const { log, read, arrive } = await openLongRoom(page);
  await messageAction(
    log.locator('[data-message-id="long0099"]'),
    "More",
    isMobile,
  );
  await expect(page.getByRole("menuitem", { name: "Report" })).toBeVisible();
  arrive("one more while you choose");
  await expect(log.getByText("one more while you choose")).toBeAttached();
  // Away, back to where you were, and away: none of it reads what's below.
  for (const by of [-300, 300, -300]) await scrollLog(log, by);
  await page.keyboard.press("Escape");
  const down = page.getByRole("button", { name: "New messages" });
  await expect(down).toBeVisible();
  expect(read).not.toContain("long0100");
  await down.click();
  await expect.poll(() => read.at(-1)).toBe("long0100");
});

test("the list resizes like the other workbenches' sidebars, and keeps its width", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "phones have no sidebar to resize");
  await signInNewUser(page, "/chat");
  const list = page.getByRole("navigation", { name: "Rooms" });
  const handle = page.getByRole("separator", { name: "Sidebar width" });
  const widthOf = async () =>
    Math.round((await list.boundingBox())?.width ?? 0);
  await expect(handle).toBeVisible();
  // The workbenches' shared width: 360 unless someone chose another.
  expect(await widthOf()).toBe(360);
  await handle.focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect.poll(widthOf).toBe(392);
  await page.reload();
  await expect(handle).toHaveAttribute("aria-valuenow", "392");
  expect(await widthOf()).toBe(392);
  await handle.dblclick();
  await expect.poll(widthOf).toBe(360);
});

test("a room whose newest message came back as nothing is one line from the list's first frame", async ({
  page,
  isMobile,
}) => {
  // Review round 18: a preview's rooms start empty over a shared database,
  // so the unread counts say a room has messages and its newest comes back
  // as nothing: its row kept a second line of nothing, 54px, not 36.
  test.skip(isMobile, "the list beside the room");
  test.slow();
  // A course no test here posts in: the open room's socket would bring a
  // message of theirs, and its row a second line.
  const course = "GEOL204";
  const room = `${TERM}:${course}:0101`;
  await signInNewUser(page, "/chat");
  await syncPlan(page, "tstudent", [course]);
  await page.route("**/api/chat/unread", (route) =>
    route.fulfill({
      json: {
        rooms: [
          {
            room,
            courseCode: course,
            lastSeq: 3,
            unread: 0,
            lastMessageAt: new Date(Date.now() - 3_600_000).toISOString(),
            muted: false,
          },
        ],
      },
    }),
  );
  await page.route("**/api/chat/latest", async (route) => {
    await new Promise((done) => setTimeout(done, 800));
    await route.fulfill({ json: { latest: [] } });
  });
  // The row's every height, from the frame it's first drawn.
  await page.addInitScript((id) => {
    const seen: number[] = [];
    (window as unknown as { __heights: number[] }).__heights = seen;
    const look = () => {
      const row = document.querySelector(`[data-room-row="${id}"]`);
      const h = row ? Math.round(row.getBoundingClientRect().height) : 0;
      if (h > 0 && seen.at(-1) !== h) seen.push(h);
      if (performance.now() < 10_000) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }, room);
  await page.goto("/chat");
  await expect(page.locator(`[data-room-row="${room}"]`)).toBeVisible({
    timeout: 15_000,
  });
  await page.waitForTimeout(1500);
  expect(
    await page.evaluate(
      () => (window as unknown as { __heights: number[] }).__heights,
    ),
  ).toEqual([36]);
});

test("a room's time is its newest message's: none for a room without one, and none until it's in", async ({
  page,
  isMobile,
}, info) => {
  // Review round 19: CMSC351's "Everyone" said "Dec 5" over "No messages
  // yet" (the room index's time, for a room whose messages weren't there),
  // and Section 0101's time read one day, then, as its newest message came
  // in at 4.8s, another, moving 16px. The time is the newest message's.
  test.skip(isMobile, "the list beside the room");
  test.slow();
  const { course, section } = courseFor(info);
  const everyone = `${TERM}:${course}`;
  const room = `${TERM}:${course}:${section}`;
  const day = 86_400_000;
  // The room index says both have messages, the newest ten days ago.
  const indexed = new Date(Date.now() - 10 * day).toISOString();
  const newest = new Date(Date.now() - 3 * day).toISOString();
  await signInNewUser(page, "/chat");
  await syncPlan(page, "tstudent");
  await page.route("**/api/chat/unread", (route) =>
    route.fulfill({
      json: {
        rooms: [everyone, room].map((id) => ({
          room: id,
          courseCode: course,
          lastSeq: 3,
          unread: 0,
          lastMessageAt: indexed,
          muted: false,
        })),
      },
    }),
  );
  // The section's newest message comes after the list's 2s wait; the
  // answer has none for Everyone.
  await page.route("**/api/chat/latest", async (route) => {
    await new Promise((done) => setTimeout(done, 3500));
    await route.fulfill({
      json: {
        latest: [
          {
            id: "msg_e2e_round19",
            room,
            author: { directoryId: "alexp", name: "Alex Park" },
            text: "anyone get 3b?",
            deleted: false,
            createdAt: newest,
          },
        ],
      },
    });
  });
  // Each room's time, every frame it changes, from the first.
  await page.addInitScript(
    (ids) => {
      const seen: Record<string, string[]> = {};
      (window as unknown as { __times: typeof seen }).__times = seen;
      const look = () => {
        for (const id of ids) {
          const time = document.querySelector(`[data-room-row="${id}"] time`);
          const r = time?.getBoundingClientRect();
          const now =
            time && r
              ? `${time.getAttribute("datetime")} ${Math.round(r.x)} ${Math.round(r.width)}`
              : null;
          seen[id] ??= [];
          const list = seen[id];
          if (now !== null && list.at(-1) !== now) list.push(now);
        }
        if (performance.now() < 10_000) requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    },
    [everyone, room],
  );
  await page.goto("/chat");
  const row = page.locator(`[data-room-row="${room}"]`);
  await expect(row).toContainText("anyone get 3b?", { timeout: 15_000 });
  await page.waitForTimeout(1000);
  const times = await page.evaluate(
    () => (window as unknown as { __times: Record<string, string[]> }).__times,
  );
  // Everyone's newest isn't in the answer (this server's own rooms can
  // have one live, from other tests): never the index's time.
  for (const seen of times[everyone] ?? [])
    expect(seen, "Everyone").not.toMatch(new RegExp(`^${indexed} `));
  expect(times[room], "the section's room").toHaveLength(1);
  expect(times[room]?.[0]).toMatch(new RegExp(`^${newest} `));
});
