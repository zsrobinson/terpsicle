import { deviceLabel } from "~/core/pwa";
import {
  ACCOUNT_MARK_ATTR,
  NOTIFICATION_BADGE,
  NOTIFICATION_ICON,
  NOTIFICATIONS_READ_PATH,
  PUSH_SUBSCRIBE_PATH,
  PWA_START_URL,
  SW_NOTIFICATIONS_READ_MESSAGE,
  SW_SKIP_WAITING_MESSAGE,
} from "~/core/schema";

// The service worker (served at /sw.js by the Worker): makes Terpsicle an
// installable app that opens offline, and shows web push notifications
// (docs/V2.md §3.2). Plans and the catalog already live in IndexedDB; what
// an offline load lacked was the page itself and its scripts.
//
// - Pages are network-first: online, every load gets the current deploy's
//   HTML (and a copy is kept); only when the network fails is the last copy
//   of that page used, else the most recently kept page (every path serves
//   the same app). So a new deploy is always picked up on the next online
//   load, and there's no "stuck on an old version" state to escape.
//   A copy names its own build's files, which go when a new version takes
//   over, so one from a build whose files are here comes first, then any that
//   can at least start.
//   The kept copy never says it was asked for signed in: opened offline
//   after signing out, it would hold an empty account's place. This
//   browser's own record says which it is (~/lib/boot-hints).
// - The app shell's hashed build files are precached when a new version
//   installs (the list comes from the client build: scripts/pwa-precache.ts).
//   Other build files (/assets/*) never change either, so they're
//   cache-first, kept as they're fetched (lazy chunks too), oldest dropped
//   past a cap.
// - Never cached, navigations included: /api (answers are per person; the
//   sign-in redirects are navigations), /auth and /avatars. /data
//   isn't either: IndexedDB already keeps it, and the manifests are
//   `no-cache` so the app's 60-second poll sees a new catalog at once; a
//   stale-while-revalidate copy would hide it for a poll (DATA.md §2.5, §5.1).
// - A new version waits until the app asks it to take over ("Update ready"
//   → Reload, src/features/pwa/service-worker-registration.ts) or every tab closes.
// - Push: shows the payload (`PushPayloadSchema`), one notification per tag
//   (V2 §6.7: the server words it for the whole group, with its count),
//   buzzing again only when the payload says so, and sets the app badge to
//   the inbox's unread count. Pushes arrive as Declarative Web Push
//   messages (`pushMessage` in ~/core/push), marked `mutable`, so Safari
//   18.4+ hands them to us where we run; they keep the payload's own
//   members at the top level, which is all this reads (and all a /sw.js
//   from before them reads too). A click focuses a window already on its URL,
//   else takes an open one there, else opens one; it also closes the tag,
//   reads its inbox item (`notifications/read`, with the session cookie)
//   and tells open pages the new unread count. A subscription the browser
//   replaces is saved again.
//
// To retire it, serve a /sw.js whose activate handler calls
// `self.registration.unregister()`; browsers check /sw.js on every
// navigation (it's served no-cache), so it spreads on the next visit.

/** Bump to drop every cache the previous service worker kept. */
export const SERVICE_WORKER_VERSION = 2;
/** Build files kept at most; a deploy has a few dozen. */
export const MAX_CACHED_ASSETS = 400;

// The parts of the service worker scope this uses, so tests can fake them.
interface SwEvent {
  waitUntil(promise: Promise<unknown>): void;
}
interface SwFetchEvent extends SwEvent {
  /** `mode` is "navigate" for page loads (browsers only; Workers types lack it). */
  request: Request & { readonly mode?: string };
  respondWith(response: Promise<Response>): void;
}
interface SwMessageEvent extends SwEvent {
  data: unknown;
}
interface SwPushEvent extends SwEvent {
  data: { json(): unknown } | null;
}
interface SwNotificationClickEvent extends SwEvent {
  notification: { data: unknown; close(): void };
}
export interface SwPushSubscription {
  options?: { applicationServerKey: ArrayBuffer | null };
  toJSON(): { endpoint?: string; keys?: Record<string, string> };
}
interface SwPushSubscriptionChangeEvent extends SwEvent {
  oldSubscription: SwPushSubscription | null;
  newSubscription: SwPushSubscription | null;
}
export interface SwWindowClient {
  url: string;
  focus(): Promise<unknown>;
  /** Resolves null (or rejects) when the page isn't one this worker controls. */
  navigate(url: string): Promise<unknown>;
  postMessage(message: unknown): void;
}
export interface SwNotificationOptions {
  body: string;
  tag?: string;
  icon: string;
  badge: string;
  /** Buzz again though it replaces a notification with its tag. */
  renotify?: boolean;
  /** `id`: the inbox row a click reads. */
  data: { url: string; tag?: string; id?: string };
}
/** A notification showing now, as `getNotifications` gives it. */
export interface SwShownNotification {
  data: unknown;
  close(): void;
}
export interface SwScope {
  location: { origin: string };
  addEventListener(
    type: "install" | "activate",
    listener: (event: SwEvent) => void,
  ): void;
  addEventListener(
    type: "fetch",
    listener: (event: SwFetchEvent) => void,
  ): void;
  addEventListener(
    type: "message",
    listener: (event: SwMessageEvent) => void,
  ): void;
  addEventListener(type: "push", listener: (event: SwPushEvent) => void): void;
  addEventListener(
    type: "notificationclick",
    listener: (event: SwNotificationClickEvent) => void,
  ): void;
  addEventListener(
    type: "pushsubscriptionchange",
    listener: (event: SwPushSubscriptionChangeEvent) => void,
  ): void;
  skipWaiting(): Promise<void>;
  /** The Badging API is on some browsers' workers only. */
  navigator: {
    userAgent: string;
    setAppBadge?: (count: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  registration: {
    showNotification(
      title: string,
      options: SwNotificationOptions,
    ): Promise<void>;
    getNotifications(filter: {
      tag: string;
    }): Promise<readonly SwShownNotification[]>;
    pushManager: {
      subscribe(options: {
        userVisibleOnly: true;
        applicationServerKey: ArrayBuffer;
      }): Promise<SwPushSubscription>;
    };
  };
  clients: {
    claim(): Promise<void>;
    matchAll(options: {
      type: "window";
      includeUncontrolled: boolean;
    }): Promise<readonly SwWindowClient[]>;
    openWindow(url: string): Promise<unknown>;
  };
}
export interface SwCache {
  match(
    request: Request | string,
    options?: { ignoreVary?: boolean },
  ): Promise<Response | undefined>;
  put(request: Request | string, response: Response): Promise<void>;
  keys(): Promise<readonly Request[]>;
  delete(request: Request | string): Promise<boolean>;
}
export interface SwCaches {
  open(name: string): Promise<SwCache>;
  keys(): Promise<string[]>;
  delete(name: string): Promise<boolean>;
}

export interface ServiceWorkerConfig {
  version: number;
  maxAssets: number;
  /** Names this build's precache; changes whenever the list does. */
  build: string;
  /** Root-relative URLs of the app shell's build files. */
  precache: readonly string[];
  startUrl: string;
  /** On `<html>` where a page was asked for with a session. */
  sessionMark: string;
  icon: string;
  badge: string;
  skipWaitingMessage: string;
  subscribePath: string;
  /** Where a click reads its inbox row. */
  readPath: string;
  /** What open pages hear once a click has read something. */
  readMessage: string;
}

export interface ShownPush {
  v: 1;
  type: string;
  title: string;
  body: string;
  url: string;
  tag: string;
  count?: number;
  badge?: number;
  renotify?: boolean;
  id?: string;
}

// Stringified into /sw.js (the service worker can't load zod), so it must
// be self-contained. The same checks as `PushPayloadSchema` in
// ~/core/schema; service-worker.test.ts holds the two together.
/** A push payload as sent, or null when it isn't one. */
export function readPushPayload(raw: unknown): ShownPush | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw))
    return null;
  const { v, type, title, body, url, tag, count, badge, renotify, id } =
    raw as Record<string, unknown>;
  if (v !== 1) return null;
  if (
    type !== "seat-open" &&
    type !== "chat-mention" &&
    type !== "chat-reply" &&
    type !== "admin-urgent" &&
    type !== "todo-due" &&
    type !== "test"
  )
    return null;
  if (typeof title !== "string") return null;
  const cleanTitle = title.trim();
  if (cleanTitle.length < 1 || cleanTitle.length > 120) return null;
  if (typeof body !== "string" || body.length > 400) return null;
  if (typeof url !== "string" || url.length > 2048 || !/^\/(?!\/)/.test(url))
    return null;
  if (typeof tag !== "string" || tag.length < 1 || tag.length > 64) return null;
  const whole = (n: unknown, min: number) =>
    typeof n === "number" && Number.isInteger(n) && n >= min && n <= 100_000;
  if (count !== undefined && !whole(count, 1)) return null;
  if (badge !== undefined && !whole(badge, 0)) return null;
  if (renotify !== undefined && typeof renotify !== "boolean") return null;
  if (
    id !== undefined &&
    (typeof id !== "string" || id.length < 1 || id.length > 200)
  )
    return null;
  return {
    v,
    type,
    title: cleanTitle,
    body,
    url,
    tag,
    ...(count === undefined ? {} : { count: count as number }),
    ...(badge === undefined ? {} : { badge: badge as number }),
    ...(renotify === undefined ? {} : { renotify }),
    ...(id === undefined ? {} : { id }),
  };
}

// Stringified into /sw.js, so it must be self-contained: no imports, no
// references to anything else in this module.
export function installServiceWorker(
  sw: SwScope,
  cacheStorage: SwCaches,
  doFetch: (request: Request) => Promise<Response>,
  readPush: (raw: unknown) => ShownPush | null,
  labelDevice: (userAgent: string) => string,
  config: ServiceWorkerConfig,
) {
  const PAGES = `terpsicle-pages-v${config.version}`;
  const PASS = /^\/(api|auth|avatars|data)(\/|$)/;
  const ASSETS = `terpsicle-assets-v${config.version}`;
  const SHELLS = `terpsicle-shell-v${config.version}-`;
  const SHELL = `${SHELLS}${config.build}`;
  const origin = sw.location.origin;

  sw.addEventListener("install", (event) => {
    // Precache the shell. Best effort: a file that fails (a deploy switching
    // over) is fetched and kept on first use instead, and a half-filled
    // shell never blocks the update. No skipWaiting: a new version waits
    // for the app's "Update ready" → Reload, or for every tab to close.
    event.waitUntil(
      (async () => {
        const shell = await cacheStorage.open(SHELL);
        await Promise.allSettled(
          config.precache.map(async (path) => {
            const url = `${origin}${path}`;
            if (await shell.match(url)) return;
            const response = await doFetch(new Request(url));
            if (response.ok) await shell.put(url, response);
          }),
        );
        // A first visit's page loaded before there was a worker to keep it,
        // so everything was here but a page to open it with, and the browser
        // showed its own error offline until a second one loaded. Any page
        // opens as whichever was asked for, so the start page is enough.
        const pages = await cacheStorage.open(PAGES);
        if ((await pages.keys()).length > 0) return;
        const start = `${origin}${config.startUrl}`;
        await page(new Request(start), start).catch(() => {});
      })(),
    );
  });

  sw.addEventListener("message", (event) => {
    const data = event.data as { type?: unknown } | null;
    if (data && data.type === config.skipWaitingMessage) void sw.skipWaiting();
  });

  /**
   * A build file from the first of these caches that has it. Whatever its
   * server varies on: a file named for its contents is one thing to everyone.
   */
  const keptFile = async (
    file: Request | string,
    names: readonly string[],
  ): Promise<Response | undefined> => {
    for (const name of names) {
      const cache = await cacheStorage.open(name);
      const kept = await cache.match(file, { ignoreVary: true });
      if (kept) return kept;
    }
    return undefined;
  };

  /**
   * Whether a kept page is from the build with these scripts in its shell: its
   * import map names every one of its build's. Another build's can start here
   * and still have tools whose files are gone.
   */
  const isFrom = async (
    kept: Response,
    scripts: readonly string[],
  ): Promise<boolean> => {
    if (scripts.length === 0) return false;
    const html = await kept.text();
    return scripts.every((file) => html.includes(file));
  };

  /** Whether a kept page can start offline: these caches have every script and stylesheet it names. */
  const starts = async (
    kept: Response,
    names: readonly string[],
  ): Promise<boolean> => {
    // Its import map names every file of its build, needed or not, by names
    // no file has too (scripts/import-map.ts).
    const html = (await kept.text()).replace(
      /<script type="importmap"[\s\S]*?<\/script>/,
      "",
    );
    const files = html.match(/\/assets\/[^"'\s\\<>()]+\.(?:js|css)\b/g);
    for (const file of new Set(files))
      if (!(await keptFile(`${origin}${file}`, names))) return false;
    return true;
  };

  /**
   * The scripts in a build's shell, as paths; none where this build's own are
   * known not to be all here (one failed to install).
   */
  const shellScripts = async (name: string): Promise<readonly string[]> => {
    const isScript = (file: string) => file.endsWith(".js");
    if (name !== SHELL) {
      const kept = await (await cacheStorage.open(name)).keys();
      return kept.map((file) => new URL(file.url).pathname).filter(isScript);
    }
    const scripts = config.precache.filter(isScript);
    for (const file of scripts)
      if (!(await keptFile(`${origin}${file}`, [SHELL, ASSETS]))) return [];
    return scripts;
  };

  /** Whether any kept page is from this shell's build, and can start with these caches. */
  const anyFrom = async (
    shell: string,
    names: readonly string[],
  ): Promise<boolean> => {
    const cache = await cacheStorage.open(PAGES);
    const scripts = await shellScripts(shell);
    for (const key of [...(await cache.keys())].reverse()) {
      const kept = await cache.match(key);
      if (
        kept &&
        (await isFrom(kept.clone(), scripts)) &&
        (await starts(kept, names))
      )
        return true;
    }
    return false;
  };

  /**
   * The shell of the version before that something still needs: when no kept
   * page is from this build yet (it took over before one loaded), the newest
   * old shell a kept page is from, so there's always one that opens offline
   * with all its tools. It goes the next time a version takes over.
   */
  const spareShell = async (
    names: readonly string[],
  ): Promise<string | undefined> => {
    if (!names.includes(PAGES) || (await anyFrom(SHELL, [SHELL, ASSETS])))
      return undefined;
    const old = names.filter((n) => n.startsWith(SHELLS) && n !== SHELL);
    for (const name of old.reverse())
      if (await anyFrom(name, [name, SHELL, ASSETS])) return name;
    return undefined;
  };

  sw.addEventListener("activate", (event) => {
    event.waitUntil(
      (async () => {
        try {
          const names = await cacheStorage.keys();
          const keep = [PAGES, ASSETS, SHELL, await spareShell(names)];
          for (const name of names)
            if (name.startsWith("terpsicle-") && !keep.includes(name))
              await cacheStorage.delete(name);
        } finally {
          // Whatever the caches did: Reload waits for this (watchForUpdates).
          await sw.clients.claim();
        }
      })(),
    );
  });

  /** Other builds' shells here: a spare one (`activate`), or the next version's, waiting. */
  const otherShells = async (): Promise<string[]> =>
    (await cacheStorage.keys()).filter(
      (name) => name.startsWith(SHELLS) && name !== SHELL,
    );

  /** A page as anyone would be given it: without the mark of a session. */
  const unmarked = async (response: Response): Promise<Response> => {
    const headers = new Headers(response.headers);
    // The text is read decoded, and may be shorter.
    headers.delete("Content-Encoding");
    headers.delete("Content-Length");
    const html = await response.text();
    return new Response(html.replace(config.sessionMark, ""), { headers });
  };

  const page = async (request: Request, key: string): Promise<Response> => {
    const cache = await cacheStorage.open(PAGES);
    try {
      const response = await doFetch(request);
      const type = response.headers.get("Content-Type") ?? "";
      // `no-store` marks a page that depends on who's asking (the admin
      // panel: src/server/worker.ts), which no cache may keep or hand to
      // another path offline.
      const keep = !/no-store/i.test(
        response.headers.get("Cache-Control") ?? "",
      );
      if (response.ok && keep && type.startsWith("text/html")) {
        const copy = await unmarked(response.clone());
        try {
          await cache.put(key, copy);
        } catch {
          // No room on the device: the page still loads, from the network.
        }
      }
      return response;
    } catch (error) {
      // Offline: the last copy of this page, else the installed app's start
      // page, else the page kept most recently (a put moves its entry to the
      // end), since every path serves the same app: the first from a build
      // whose shell is here, else the first that can start.
      const shells = [SHELL, ...(await otherShells())];
      const files = [ASSETS, ...shells];
      const builds = await Promise.all(shells.map(shellScripts));
      const newestFirst = [...(await cache.keys())].reverse();
      let starting: Response | undefined;
      let first: Response | undefined;
      for (const url of [key, `${origin}${config.startUrl}`, ...newestFirst]) {
        const saved = await cache.match(url);
        if (!saved) continue;
        first ??= saved;
        if (!(await starts(saved.clone(), files))) continue;
        for (const build of builds)
          if (await isFrom(saved.clone(), build)) return saved;
        starting ??= saved;
      }
      const last = starting ?? first;
      if (last) return last;
      throw error;
    }
  };

  const asset = async (request: Request): Promise<Response> => {
    const saved =
      (await keptFile(request, [SHELL, ASSETS])) ??
      (await keptFile(request, await otherShells()));
    if (saved) return saved;
    const response = await doFetch(request);
    if (response.ok) {
      try {
        const cache = await cacheStorage.open(ASSETS);
        await cache.put(request, response.clone());
        const keys = await cache.keys();
        // Oldest first (insertion order).
        for (const old of keys.slice(
          0,
          Math.max(0, keys.length - config.maxAssets),
        ))
          await cache.delete(old);
      } catch {
        // No room on the device: the file still loads, from the network.
      }
    }
    return response;
  };

  sw.addEventListener("fetch", (event) => {
    const request = event.request;
    if (request.method !== "GET") return;
    const url = new URL(request.url);
    if (url.origin !== origin) return;
    // Network only, navigations too (see above).
    if (PASS.test(url.pathname)) return;
    if (request.mode === "navigate") {
      // The query (?plan=…) doesn't change the page, only what it shows.
      event.respondWith(page(request, `${url.origin}${url.pathname}`));
      return;
    }
    if (url.pathname.startsWith("/assets/")) event.respondWith(asset(request));
  });

  sw.addEventListener("push", (event) => {
    let raw: unknown = null;
    try {
      raw = event.data ? event.data.json() : null;
    } catch {
      raw = null;
    }
    // Every push must show something (browsers require it), so a payload we
    // can't read still says where to look.
    const push = readPush(raw);
    // The app icon's number is the inbox's unread count (V2 §6.7), where the
    // browser has the Badging API.
    const setBadge = async (count: number) => {
      try {
        if (count > 0) await sw.navigator.setAppBadge?.(count);
        else await sw.navigator.clearAppBadge?.();
      } catch {
        // A badge is a nicety: never let it stop the notification.
      }
    };
    event.waitUntil(
      push
        ? (async () => {
            // One notification per tag: the push is already worded for the
            // whole group ("3 mentions in CMSC351") and replaces the one
            // showing, which buzzes again only when the push says to.
            const showing = await sw.registration.getNotifications({
              tag: push.tag,
            });
            await sw.registration.showNotification(push.title, {
              body: push.body,
              tag: push.tag,
              icon: config.icon,
              badge: config.badge,
              ...(push.renotify && showing.length > 0
                ? { renotify: true }
                : {}),
              data: {
                url: push.url,
                tag: push.tag,
                ...(push.id ? { id: push.id } : {}),
              },
            });
            if (push.badge !== undefined) await setBadge(push.badge);
          })()
        : sw.registration.showNotification("Terpsicle", {
            body: "Open the app for details.",
            icon: config.icon,
            badge: config.badge,
            data: { url: config.startUrl },
          }),
    );
  });

  sw.addEventListener("notificationclick", (event) => {
    event.notification.close();
    const data = event.notification.data as {
      url?: unknown;
      tag?: unknown;
      id?: unknown;
    } | null;
    const path =
      data && typeof data.url === "string" && /^\/(?!\/)/.test(data.url)
        ? data.url
        : config.startUrl;
    const target = new URL(path, origin).href;
    const tag = data && typeof data.tag === "string" ? data.tag : null;
    const id = data && typeof data.id === "string" ? data.id : null;

    // A click reads its inbox item (the session cookie goes along: same
    // origin), closes whatever else shows under its tag, and brings the
    // badge and any open page's bell down to what's left unread.
    const read = async () => {
      if (tag)
        for (const other of await sw.registration.getNotifications({ tag }))
          other.close();
      if (!id) return;
      try {
        const response = await doFetch(
          new Request(`${origin}${config.readPath}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ids: [id] }),
          }),
        );
        if (!response.ok) return;
        const answer = (await response.json()) as { unread?: unknown };
        const unread = answer.unread;
        if (typeof unread !== "number") return;
        try {
          if (unread > 0) await sw.navigator.setAppBadge?.(unread);
          else await sw.navigator.clearAppBadge?.();
        } catch {
          // No badge here.
        }
        const pages = await sw.clients.matchAll({
          type: "window",
          includeUncontrolled: true,
        });
        for (const page of pages)
          page.postMessage({ type: config.readMessage, unread });
      } catch {
        // Offline or signed out: the page reads it when it opens.
      }
    };

    const go = async () => {
      const windows = await sw.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const there = windows.find((w) => w.url === target);
      if (there) {
        await there.focus();
        return;
      }
      // Reuse an open Terpsicle window rather than stacking up new ones.
      const open = windows[0];
      if (open) {
        try {
          await open.focus();
          if (await open.navigate(target)) return;
        } catch {
          // Not one this worker controls: open a new window instead.
        }
      }
      await sw.clients.openWindow(target);
    };

    event.waitUntil(Promise.all([go(), read()]));
  });

  // The browser replaced (or dropped) the push subscription: subscribe again
  // with the same VAPID key and save it, as the app does (same-origin, so the
  // session cookie goes along). Without the old key there's nothing to reuse;
  // the app subscribes again on its next open.
  sw.addEventListener("pushsubscriptionchange", (event) => {
    event.waitUntil(
      (async () => {
        const key = event.oldSubscription?.options?.applicationServerKey;
        const next =
          event.newSubscription ??
          (key
            ? await sw.registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: key,
              })
            : null);
        if (!next) return;
        const { endpoint, keys } = next.toJSON();
        if (!endpoint || !keys) return;
        await doFetch(
          new Request(`${origin}${config.subscribePath}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              endpoint,
              keys: { p256dh: keys.p256dh, auth: keys.auth },
              label: labelDevice(sw.navigator.userAgent),
            }),
          }),
        );
      })(),
    );
  });
}

/** A short, stable name for a precache list (djb2), so each build gets its own cache. */
export function precacheBuildId(precache: readonly string[]): string {
  let hash = 5381;
  for (const char of precache.join("\n"))
    hash = ((hash * 33) ^ char.charCodeAt(0)) >>> 0;
  return hash.toString(36);
}

/** The body of /sw.js for a build's precache list (empty in dev). */
export function serviceWorkerScript(precache: readonly string[]): string {
  const config: ServiceWorkerConfig = {
    version: SERVICE_WORKER_VERSION,
    maxAssets: MAX_CACHED_ASSETS,
    build: precacheBuildId(precache),
    precache,
    startUrl: PWA_START_URL,
    sessionMark: ` ${ACCOUNT_MARK_ATTR}="in"`,
    icon: NOTIFICATION_ICON,
    badge: NOTIFICATION_BADGE,
    skipWaitingMessage: SW_SKIP_WAITING_MESSAGE,
    subscribePath: PUSH_SUBSCRIBE_PATH,
    readPath: NOTIFICATIONS_READ_PATH,
    readMessage: SW_NOTIFICATIONS_READ_MESSAGE,
  };
  return `(${installServiceWorker.toString()})(self, caches, (request) => fetch(request), ${readPushPayload.toString()}, ${deviceLabel.toString()}, ${JSON.stringify(config)});\n`;
}
