// Recovering from a deploy: a new version removes the old version's hashed
// files, so a page from before it asks for scripts that are gone. Reloading
// once fetches the new HTML and its files, and what the person had is saved. If
// a reload a moment ago didn't help, say so plainly instead of looping.
//
// Only a file that's gone calls for that, so this asks for the file again and
// acts only on a 404: a chunk the network dropped is the app's to retry
// (~/lib/lazy-component). That goes for the app's own entry <script> too:
// without it no app code runs, which is why this is an inline script in the
// head, but Safari also says it failed when someone follows a link before it's
// here, and a reload then would take them back to the page they were leaving.
// An entry that's still there and hasn't started the page after a wait is fatal
// all the same.
//
// A chunk keeps its name when only what it imports has changed, so one that's
// still there may have failed for a file that isn't: the site's import map then
// says whether a new version is out.
//
// The note never goes into a page that's still starting: a node added to <body>
// before React has taken it over can leave the page drawn but dead. It waits
// for the app to say it has started (`markBooted`, from the root layout), and
// shows then as a small note at the bottom; only a page that never starts gets
// it in the middle.

import { BOOTED_EVENT } from "./booted";
import { CHUNK_MISSING } from "./chunk-load-error";

export const LOAD_RECOVERY_KEY = "terpsicle:reloaded-for-assets";
/** Within this long of the last automatic reload, don't reload again. */
export const LOAD_RECOVERY_WINDOW_MS = 5 * 60 * 1000;
/** After a failure, how long past `load` a page may take to start. */
export const BOOT_WAIT_MS = 10_000;
/** At most this often, whether a new version is out: parts retry on their own. */
export const VERSION_CHECK_MS = 5 * 60 * 1000;

// Stringified into the document head, so it must be self-contained: no
// imports, no references to anything else in this module.
function recoverFromMissingAssets(
  storageKey: string,
  windowMs: number,
  bootedEvent: string,
  bootWaitMs: number,
  missingWords: string,
  versionCheckMs: number,
) {
  let booted = false;
  let handled = false;
  let noteWanted = false;
  let watching = false;
  let versionAsked = Number.NEGATIVE_INFINITY;

  const removeNote = () => document.getElementById("load-error")?.remove();

  const showNote = (fatal: boolean) => {
    const render = () => {
      if (document.getElementById("load-error")) return;
      const box = document.createElement("div");
      box.id = "load-error";
      box.setAttribute("role", fatal ? "alert" : "status");
      // Inline styles and system colors: the stylesheet may be what failed.
      // A page that started gets it at the bottom, out of the way.
      box.style.cssText = `position:fixed;left:50%;${fatal ? "top:50%;transform:translate(-50%,-50%)" : "bottom:max(16px,env(safe-area-inset-bottom));transform:translateX(-50%)"};z-index:2147483647;max-width:min(360px,calc(100vw - 32px));padding:12px 14px;border-radius:10px;border:1px solid GrayText;background:Canvas;color:CanvasText;color-scheme:light dark;font:13px/1.45 system-ui,sans-serif;box-shadow:0 4px 16px rgb(0 0 0/.18)`;
      const text = document.createElement("p");
      text.style.margin = "0 0 8px";
      text.textContent =
        "Terpsicle couldn't load all of its files. A new version may be going out right now. Try again in a minute; your schedules and plans are saved.";
      const button = (label: string, title: string, onClick: () => void) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = label;
        b.title = title;
        b.style.cssText =
          "font:inherit;padding:4px 10px;margin-right:8px;border-radius:6px;border:1px solid GrayText;background:ButtonFace;color:ButtonText;cursor:pointer";
        b.addEventListener("click", onClick);
        return b;
      };
      box.append(
        text,
        button("Reload", "Reload the page", () => window.location.reload()),
      );
      if (!fatal)
        box.append(button("Dismiss", "Hide this note", () => box.remove()));
      document.body.append(box);
    };
    if (document.body) render();
    else document.addEventListener("DOMContentLoaded", render);
  };

  // The note waits for the app to start; a page that never does gets it in
  // the middle, as all there is.
  const note = () => {
    if (booted) showNote(false);
    else {
      noteWanted = true;
      watchBoot();
    }
  };

  const recover = (fatal: boolean) => {
    if (handled) return;
    handled = true;
    const now = Date.now();
    let last = 0;
    try {
      last = Number(window.sessionStorage.getItem(storageKey)) || 0;
      if (now - last > windowMs) {
        window.sessionStorage.setItem(storageKey, String(now));
        window.location.reload();
        return;
      }
    } catch {
      // No sessionStorage means no loop guard: don't risk reloading forever.
    }
    // The entry failed: React will never take this page over, so the note
    // can go in now.
    if (fatal) showNote(true);
    else note();
  };

  // If a file failed and the app hasn't started well after the page loaded,
  // it isn't going to: that's fatal, whatever failed.
  function watchBoot() {
    if (watching) return;
    watching = true;
    const check = () =>
      setTimeout(() => {
        if (booted) return;
        if (noteWanted || handled) showNote(true);
        else recover(true);
      }, bootWaitMs);
    if (document.readyState === "complete") check();
    else window.addEventListener("load", check);
  }

  window.addEventListener(bootedEvent, () => {
    booted = true;
    // A fatal note from a slow start gives way to the small one.
    if (document.getElementById("load-error")?.getAttribute("role") === "alert")
      removeNote();
    if (noteWanted) showNote(false);
  });

  // Whether the site's files are still this page's: its import map names them
  // all (scripts/import-map.ts), on our own 404 page too. A page without one
  // (an error, a sign-in wall) says nothing either way.
  const checkVersion = (fatal: boolean) => {
    const mapOf = (page: Document) =>
      page.querySelector('script[type="importmap"]')?.textContent;
    const ours = mapOf(document);
    const now = Date.now();
    if (!ours || handled || now - versionAsked < versionCheckMs) return;
    versionAsked = now;
    fetch(window.location.pathname, { cache: "no-store" })
      .then((response) => response.text())
      .then(
        (html) => {
          const theirs = mapOf(
            new DOMParser().parseFromString(html, "text/html"),
          );
          if (theirs && theirs !== ours) recover(fatal);
        },
        // Offline: ask again at the next failure.
        () => {
          versionAsked = Number.NEGATIVE_INFINITY;
        },
      );
  };

  // A file that didn't arrive: gone (a deploy), or only the network?
  const probe = (url: string, fatal: boolean) => {
    watchBoot();
    fetch(url, { method: "HEAD", cache: "no-store" }).then(
      (response) => {
        if (response.status === 404 || response.status === 410) recover(fatal);
        else if (response.ok) checkVersion(fatal);
      },
      // Offline, flaky or leaving: the app asks for it again itself.
      () => {},
    );
  };

  const assetIn = (text: string) =>
    /(?:https?:\/\/[^\s'"]+)?\/assets\/[^\s'"]+\.(?:js|css)/.exec(text)?.[0];

  // A <script> or stylesheet from the build failed to load (errors on
  // elements don't bubble, so listen in the capture phase). A <script> is
  // the entry, so fatal if it's gone.
  // A modulepreload link is left to the import that needs it.
  window.addEventListener(
    "error",
    (event) => {
      const target = event.target;
      if (target instanceof HTMLScriptElement) {
        if (target.src.includes("/assets/")) probe(target.src, true);
      } else if (
        target instanceof HTMLLinkElement &&
        target.rel === "stylesheet" &&
        target.href.includes("/assets/")
      )
        probe(target.href, false);
    },
    true,
  );
  // Vite's lazy-chunk loader: a chunk or its CSS failed. A script's failure
  // goes on to whoever asked for it, so a route's is asked for again on the
  // next visit: settling on nothing instead, the router took it for loaded and
  // the page stayed broken until a reload. It goes in our words, since the
  // router reloads the page at once for the browser's, and a file the network
  // dropped doesn't need that (nor would one offline). CSS is taken here: the
  // module still loads without it.
  window.addEventListener("vite:preloadError", (event) => {
    const payload = (event as Event & { payload?: { message?: unknown } })
      .payload;
    const url = assetIn(String(payload?.message ?? ""));
    // Safari's words for a script name no file; a stylesheet's always do.
    if (payload && !url?.endsWith(".css"))
      payload.message = url ? `${missingWords} (${url})` : missingWords;
    else event.preventDefault();
    if (url) probe(url, false);
    else {
      watchBoot();
      checkVersion(false);
    }
  });
  // A dynamic import() that failed outside Vite's loader.
  window.addEventListener("unhandledrejection", (event) => {
    const reason = event.reason as { message?: unknown } | undefined;
    const message = String(reason?.message ?? reason ?? "");
    // Asked about already, above, by an import nobody waits on.
    if (message.startsWith(missingWords)) {
      event.preventDefault();
      return;
    }
    if (
      /dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(
        message,
      )
    ) {
      const url = assetIn(message);
      if (url) probe(url, false);
      else {
        watchBoot();
        checkVersion(false);
      }
    }
  });
}

export const loadRecoveryScript = `(${recoverFromMissingAssets.toString()})(${JSON.stringify(LOAD_RECOVERY_KEY)}, ${LOAD_RECOVERY_WINDOW_MS}, ${JSON.stringify(BOOTED_EVENT)}, ${BOOT_WAIT_MS}, ${JSON.stringify(CHUNK_MISSING)}, ${VERSION_CHECK_MS});`;
