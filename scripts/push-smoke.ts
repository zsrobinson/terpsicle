// A real web push, end to end, from this machine (docs/TESTING.md, "Push
// through a real push service"): headless Firefox subscribes on a throwaway
// local page with test mode's VAPID key, the app's own sender
// (src/server/push/send.ts) encrypts a "Due tomorrow" push and posts it to
// Mozilla's push service, and the page's service worker must receive the
// same words, decrypted. It checks what the fake push service in the
// Worker tests can't: that a real push service takes our VAPID JWT and
// RFC 8291 body, and that a browser opens it.
//
//   pnpm tsx scripts/push-smoke.ts
//
// It reaches the network (Mozilla's autopush), so it's never in CI. It uses
// test mode's key pair only, a subscription it makes and throws away, and
// sends nothing to anyone. Needs Playwright's Firefox (`pnpm exec
// playwright install firefox` where it's missing).

import { existsSync, readdirSync } from "node:fs";
import { createServer } from "node:http";
import { homedir } from "node:os";
import path from "node:path";
import { firefox } from "@playwright/test";
import type { PushPayload } from "~/core/schema";
import { dueTomorrowPush } from "~/core/todo";
import { aTodoItem } from "~/fixtures";
import { TEST_VAPID_KEYS } from "~/server/push/config";
import { sendPush } from "~/server/push/send";

const PAGE = `<!doctype html><meta charset="utf-8"><title>push smoke</title>
<script>
window.received = [];
navigator.serviceWorker.addEventListener("message", (e) => window.received.push(e.data));
window.subscribe = async (key) => {
  const reg = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;
  const raw = atob(key.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
  return sub.toJSON();
};
</script>`;

const WORKER = `self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("push", (e) => e.waitUntil((async () => {
  const text = e.data ? e.data.text() : null;
  for (const c of await self.clients.matchAll({ includeUncontrolled: true }))
    c.postMessage(text);
  await self.registration.showNotification("Push smoke test").catch(() => {});
})()));`;

/** Playwright's Firefox, or the newest one in its cache. */
function firefoxExecutable(): string | undefined {
  if (existsSync(firefox.executablePath())) return undefined;
  const root =
    process.env.PLAYWRIGHT_BROWSERS_PATH ??
    path.join(homedir(), ".cache", "ms-playwright");
  if (!existsSync(root)) return undefined;
  const newest = readdirSync(root)
    .filter((name) => /^firefox-\d+$/.test(name))
    .sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]))[0];
  const binary = newest && path.join(root, newest, "firefox", "firefox");
  return binary && existsSync(binary) ? binary : undefined;
}

interface Subscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

async function main(): Promise<boolean> {
  const server = createServer((request, response) => {
    const worker = request.url === "/sw.js";
    response.setHeader(
      "Content-Type",
      worker ? "text/javascript" : "text/html; charset=utf-8",
    );
    response.end(worker ? WORKER : PAGE);
  }).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address() as { port: number };
  const executablePath = firefoxExecutable();
  const browser = await firefox.launch({
    ...(executablePath ? { executablePath } : {}),
    firefoxUserPrefs: {
      "dom.push.enabled": true,
      "dom.push.connection.enabled": true,
      "dom.push.serverURL": "wss://push.services.mozilla.com/",
      "dom.serviceWorkers.enabled": true,
      "permissions.default.desktop-notification": 1,
    },
  });
  try {
    const page = await browser.newPage();
    // localhost is a secure context, so the service worker may register.
    await page.goto(`http://localhost:${port}/`);
    // Firefox reaches Mozilla's push service over a socket first; a stuck
    // connection is a failure, not a hang.
    const subscription = await Promise.race([
      page.evaluate(
        (key) =>
          (
            window as unknown as {
              subscribe: (key: string) => Promise<Subscription>;
            }
          ).subscribe(key),
        TEST_VAPID_KEYS.publicKey,
      ),
      new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error("no subscription within 45 seconds")),
          45_000,
        ),
      ),
    ]);
    console.log(
      `subscribed at ${new URL(subscription.endpoint).host} (a throwaway subscription)`,
    );

    const words = dueTomorrowPush(
      [
        aTodoItem({
          title: "Project 2",
          courseCode: "CMSC216",
          dueAt: "2026-12-08T04:59:00.000Z",
          dueDate: "2026-12-07",
        }),
      ],
      "2026-12-07",
    );
    const payload: PushPayload = {
      v: 1,
      type: "todo-due",
      title: words.title,
      body: words.body,
      url: words.url,
      tag: words.tag,
    };
    const outcome = await sendPush(
      {
        enabled: true,
        ...TEST_VAPID_KEYS,
        subject: "mailto:alerts@terpsicle.com",
        allowLocal: false,
      },
      {
        endpoint: subscription.endpoint,
        p256dh: subscription.keys.p256dh,
        auth: subscription.keys.auth,
      },
      payload,
      { ttl: 60, urgency: "normal", now: new Date() },
    );
    console.log(
      `the push service answered ${outcome.status ?? "nothing"} (${outcome.effect})`,
    );
    if (outcome.effect !== "success") return false;

    const text = await page
      .waitForFunction(
        () => (window as unknown as { received: string[] }).received[0],
        null,
        { timeout: 30_000 },
      )
      .then((handle) => handle.jsonValue())
      .catch(() => null);
    if (typeof text !== "string") {
      console.log("the service worker got nothing within 30 seconds");
      return false;
    }
    const got = JSON.parse(text) as PushPayload & {
      notification?: { title: string; body: string; navigate: string };
    };
    const same =
      got.title === payload.title &&
      got.body === payload.body &&
      got.url === payload.url &&
      got.notification?.navigate === `https://terpsicle.com${payload.url}`;
    console.log(
      `the service worker got "${got.title}" / "${got.body}", opening ${got.notification?.navigate ?? "?"}`,
    );
    return same;
  } finally {
    await browser.close();
    server.close();
  }
}

main().then(
  (ok) => {
    console.log(ok ? "push smoke: ok" : "push smoke: FAILED");
    process.exit(ok ? 0 : 1);
  },
  (error: unknown) => {
    console.error(error);
    process.exit(1);
  },
);
