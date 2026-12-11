import { expect, type Page, type TestInfo, test } from "@playwright/test";
import {
  decryptPushPayload,
  exportPublicKey,
  generateKeyPair,
  toBase64url,
} from "../src/core/push";
import { NotificationSettingsResultSchema } from "../src/core/schema/notifications";
import { payloadOf } from "./push-message";
import { startPushService } from "./push-service";
import { signInNewUser } from "./test-user";

// Chat mentions end to end on `pnpm dev:mock` (V2.md §6.1): a fresh person has a
// device with notifications on, has opened the course's chat once and isn't
// looking at it now; another person types their unique name, picks them from
// the list and sends.
// Once the message is checked, the CourseChat object pushes to their
// device. The device is a key pair this test makes, and its push service a
// local server that decrypts what the Worker sends (push-settings.spec.ts
// has the same two stand-ins).

const TERM = "202701";

/**
 * Each project gets its own course, and not chat.spec.ts's: someone
 * connected to a course's chat gets no push for it, and chat.spec.ts may
 * have classmates connected to its rooms at the same time.
 */
const courseFor = (info: TestInfo) =>
  info.project.name === "mobile" ? "CMSC250" : "CMSC216";

let errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

const sameOrigin = (page: Page) => ({
  Origin: new URL(page.url()).origin,
  "Sec-Fetch-Site": "same-origin",
});

/** A plan with the course's section 0101, as the sync engine would save it. */
async function syncPlan(page: Page, who: string, course: string) {
  const now = new Date().toISOString();
  const id = `plan_e2e_notify_${who}_${Date.now().toString(36)}`;
  const response = await page.request.post("/api/sync/push", {
    headers: sameOrigin(page),
    data: {
      docs: [
        {
          kind: "plan",
          id,
          baseRev: 0,
          body: {
            id,
            termId: TERM,
            name: "Schedule A",
            order: -Date.now(),
            createdAt: now,
            updatedAt: now,
            courses: [
              {
                courseCode: course,
                sectionCode: "0101",
                snapshot: { instructors: [], delivery: "f2f", meetings: [] },
              },
            ],
          },
        },
      ],
    },
  });
  expect(response.status()).toBe(200);
}

/** Turns quiet hours off for whoever `page` is signed in as, as /settings does. */
async function quietHoursOff(page: Page) {
  const current = await page.request.post("/api/notifications/settings", {
    headers: sameOrigin(page),
    data: {},
  });
  expect(current.status()).toBe(200);
  const { settings } = NotificationSettingsResultSchema.parse(
    await current.json(),
  );
  const saved = await page.request.post("/api/notifications/settings/set", {
    headers: sameOrigin(page),
    data: { settings: { ...settings, quietHours: { on: false } } },
  });
  expect(saved.status()).toBe(200);
  expect(
    NotificationSettingsResultSchema.parse(await saved.json()).settings
      .quietHours,
  ).toEqual({ on: false });
}

test(
  "an @-mention pushes to the classmate it names",
  { tag: "@critical" },
  async ({ page, browser }, info) => {
    // Two people, a live socket, moderation and a push: longer than most.
    test.slow();
    const course = courseFor(info);
    const room = `${TERM}:${course}`;
    const service = await startPushService();
    const { viewport, baseURL } = info.project.use;
    const classmate = await browser.newContext({
      ...(viewport ? { viewport } : {}),
      ...(baseURL ? { baseURL } : {}),
    });
    try {
      // The recipient: in the course, with one device that has notifications on.
      const theirs = await classmate.newPage();
      const recipientId = await signInNewUser(theirs, "/settings");
      const recipient = `E2E ${recipientId.slice(3)}`;
      await syncPlan(theirs, "tclassmate", course);
      const pair = await generateKeyPair("ECDH", true);
      const uaPublic = await exportPublicKey(pair.publicKey);
      const authSecret = crypto.getRandomValues(new Uint8Array(16));
      const path = `/push/${Math.random().toString(36).slice(2)}`;
      const subscribed = await theirs.request.post("/api/push/subscribe", {
        headers: sameOrigin(theirs),
        data: {
          endpoint: `${service.origin}${path}`,
          keys: {
            p256dh: toBase64url(uaPublic),
            auth: toBase64url(authSecret),
          },
          label: "E2E · Chrome",
        },
      });
      expect(await subscribed.json()).toEqual({ status: "ok" });
      // Quiet hours (11pm to 8am New York) would hold the push until
      // morning, so this test would fail whenever CI runs at night. The
      // server's clock is the wall clock here; notifications.test.ts holds
      // a mention through quiet hours with a set one.
      await quietHoursOff(theirs);
      // Only people who've opened Chat are listed in their rooms and offered
      // for a mention, so the recipient opens the room once, then leaves:
      // someone still connected gets no push.
      await theirs.goto(`/chat?term=${TERM}&course=${course}&room=${room}`);
      // The room's history over its socket, after Chat's first load: a
      // load's budget.
      await expect(
        theirs.getByRole("log", { name: "Messages" }),
      ).toHaveAttribute("aria-busy", "false", { timeout: 20_000 });
      await classmate.close();

      // The sender mentions them from the room, with the autocomplete.
      const senderId = await signInNewUser(page, "/chat");
      const sender = `E2E ${senderId.slice(3)}`;
      await syncPlan(page, "tstudent", course);
      await page.goto(`/chat?term=${TERM}&course=${course}&room=${room}`);
      await expect(page.getByRole("log", { name: "Messages" })).toBeVisible();
      const gotIt = page.getByRole("button", { name: "Got it" });
      if (await gotIt.isVisible()) await gotIt.click();
      const tag = `${info.project.name}-${Date.now().toString(36)}`;
      const field = page.getByRole("textbox", { name: /^Message/ });
      await field.pressSequentially(`@${recipient}`, { delay: 20 });
      await page
        .getByRole("listbox", { name: "Mention someone in this room" })
        .getByRole("option", { name: recipient, exact: true })
        .click();
      await expect(field).toHaveValue(`@${recipient} `);
      await field.pressSequentially(`are you coming? ${tag}`);
      await field.press("Enter");

      // The push, decrypted with the device's key: who, where, and the room.
      const payload = async (words: string) => {
        for (const d of service.received.filter((r) => r.path === path)) {
          const plain = await decryptPushPayload({
            body: new Uint8Array(d.body),
            uaPrivate: pair.privateKey,
            uaPublic,
            authSecret,
          });
          const data = plain
            ? payloadOf(JSON.parse(new TextDecoder().decode(plain)))
            : null;
          if (data?.body?.includes(words)) return data;
        }
        return null;
      };
      // Its link opens the room at the message (~/core/chat/room-paths).
      const url = expect.stringMatching(
        new RegExp(`^/chat/${course}/everyone\\?message=[0-9A-Z]{26}$`),
      );
      await expect.poll(() => payload(tag), { timeout: 15_000 }).not.toBeNull();
      expect(await payload(tag)).toEqual({
        v: 1,
        type: "chat-mention",
        title: `${sender} in ${course} · Everyone`,
        body: `@${recipient} are you coming? ${tag}`,
        url,
        tag: `chat-mention:${room}`,
        count: 1,
        badge: expect.any(Number),
        renotify: true,
        id: expect.any(String),
      });

      // A second mention updates the same tag with a count, without buzzing
      // again (same person), rather than stacking another notification.
      // Mentions come from the text, so typing the name in full is enough.
      const again = `${tag}-again`;
      await field.fill(`@${recipient} also bring the notes ${again}`);
      await field.press("Enter");
      await expect
        .poll(() => payload(again), { timeout: 15_000 })
        .not.toBeNull();
      expect(await payload(again)).toEqual({
        v: 1,
        type: "chat-mention",
        title: `2 mentions in ${course} · Everyone`,
        body: `${sender}: @${recipient} also bring the notes ${again}`,
        url,
        tag: `chat-mention:${room}`,
        count: 2,
        badge: expect.any(Number),
        renotify: false,
        id: expect.any(String),
      });
    } finally {
      await classmate.close().catch(() => {});
      await service.close();
    }
  },
);
