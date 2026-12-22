// Code that runs inside the page under test, as source text. Every driver
// runs it the same way: Playwright's `page.evaluate(string)`, and Appium's
// `execute/sync` (as `return <expression>`). Plain strings, not functions,
// because a transpiled function can reference helpers (`__name`) the page
// doesn't have.

import { LOCAL_DB_NAME } from "~/core/schema";
import { QUERY_CACHE_DB_NAME } from "~/core/schema/query-cache";

/**
 * How far the visual viewport is panned inside the layout viewport, which is
 * what separates an element's rect from its place on the screen. By the spec
 * that's `offsetTop`; iOS 26 Safari adds the page's own scroll to that once
 * the keyboard has scrolled it (the recordings of 2026-12-21), while
 * `pageTop - scrollY` stays right everywhere.
 */
const PAN =
  "(vv => ({ offsetTop: vv ? vv.pageTop - scrollY : 0, offsetLeft: vv ? vv.pageLeft - scrollX : 0 }))(window.visualViewport)";

/** Wraps a function's source and its JSON arguments into one expression. */
export function call(fnSource: string, ...args: unknown[]): string {
  return `(${fnSource})(${args.map((a) => JSON.stringify(a)).join(",")})`;
}

/**
 * Installs the recorder once per page load: events (resizes, the visual
 * viewport, focus, visibility, touches, errors) and a per-frame trace of
 * whatever moved (the drawer, the viewport, the page's scroll, the focused
 * field, and the one element a scenario watches: `WATCH`, the tab bar until
 * then). Returns `fresh: true` when it had to install, which after the
 * first load means the page reloaded.
 */
export const INSTALL = `(() => {
  const w = window;
  if (w.__lab) return { fresh: false, id: w.__lab.id };
  // A reload loses this id with the rest of the page. (timeOrigin drifts by
  // tens of milliseconds in the iOS Simulator, so it can't tell.)
  const lab = { id: String(Math.random()).slice(2), events: [], frames: [], errors: [], watch: "[data-tab-bar]" };
  w.__lab = lab;
  const now = () => Math.round(performance.now());
  const describe = (el) => {
    if (!el || !el.tagName) return el === document ? "document" : String(el);
    let s = el.tagName.toLowerCase();
    if (el.id) s += "#" + el.id;
    const label = el.getAttribute("aria-label");
    if (label) s += '[aria-label="' + label + '"]';
    return s;
  };
  lab.describe = describe;
  const push = (type, detail) => {
    lab.events.push(Object.assign({ t: now(), type }, detail));
    if (lab.events.length > 3000) lab.events.splice(0, 1000);
  };
  const vv = w.visualViewport;
  const vvState = () => vv ? { h: Math.round(vv.height), top: Math.round(vv.offsetTop), scale: +vv.scale.toFixed(3) } : {};
  addEventListener("resize", () => push("resize", { innerWidth, innerHeight }));
  if (vv) {
    vv.addEventListener("resize", () => push("vv-resize", vvState()));
    vv.addEventListener("scroll", () => push("vv-scroll", vvState()));
  }
  addEventListener("scroll", () => push("scroll", { y: Math.round(scrollY) }));
  // The app's view transitions (<html data-vt-type>, ~/lib/view-transition):
  // which one starts, and when it's over (null). "vt", since "type" is the
  // event's own.
  new MutationObserver(() => push("vt", { vt: document.documentElement.dataset.vtType || null }))
    .observe(document.documentElement, { attributes: true, attributeFilter: ["data-vt-type"] });
  document.addEventListener("focusin", (e) => push("focusin", { target: describe(e.target) }));
  document.addEventListener("focusout", (e) => push("focusout", { target: describe(e.target) }));
  document.addEventListener("visibilitychange", () => push("visibility", { state: document.visibilityState }));
  addEventListener("pagehide", () => push("pagehide", {}));
  addEventListener("pageshow", (e) => push("pageshow", { persisted: e.persisted }));
  addEventListener("beforeunload", () => push("beforeunload", {}));
  addEventListener("orientationchange", () => push("orientationchange", {}));
  addEventListener("pointercancel", (e) => push("pointercancel", { target: describe(e.target) }), true);
  const touch = (type) => (e) => {
    const t = e.changedTouches[0];
    push(type, { n: e.touches.length, x: t ? +t.clientX.toFixed(1) : null, y: t ? +t.clientY.toFixed(1) : null, target: describe(e.target) });
  };
  addEventListener("touchstart", touch("touchstart"), { capture: true, passive: true });
  addEventListener("touchend", touch("touchend"), { capture: true, passive: true });
  addEventListener("error", (e) => lab.errors.push(String(e.message || e)));
  addEventListener("unhandledrejection", (e) => lab.errors.push("unhandled rejection: " + String(e.reason && e.reason.message || e.reason)));
  // Only frames where something moved, so a still screen costs nothing.
  let last = "";
  const tick = () => {
    const d = document.querySelector("[data-workbench-drawer]");
    const a = document.activeElement;
    const focused = a && a !== document.body && (a.tagName === "INPUT" || a.tagName === "TEXTAREA");
    const watched = document.querySelector(lab.watch);
    const f = [
      d ? Math.round(d.getBoundingClientRect().top) : null,
      d ? d.getAttribute("data-snap") : null,
      innerHeight,
      vv ? Math.round(vv.height) : null,
      vv ? Math.round(vv.offsetTop) : null,
      vv ? +vv.scale.toFixed(3) : null,
      Math.round(scrollY),
      focused ? Math.round(a.getBoundingClientRect().top) : null,
      watched && getComputedStyle(watched).visibility !== "hidden" ? Math.round(watched.getBoundingClientRect().top) : null,
      vv ? Math.round(vv.pageTop - scrollY) : null,
    ];
    const key = f.join();
    if (key !== last) {
      last = key;
      lab.frames.push([now()].concat(f));
      if (lab.frames.length > 6000) lab.frames.splice(0, 2000);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  push("installed", { navigation: (performance.getEntriesByType("navigation")[0] || {}).type || null });
  return { fresh: true, id: lab.id };
})()`;

/**
 * Forgets everything the app keeps in the browser: databases, storage, caches
 * and the service worker (cookies stay). Run again until it says "done", or
 * "done but for" what the browser never answered about: each piece has 3 s,
 * because on iOS 26 one hangs once the app's service worker is there.
 */
export const FORGET = `((databases) => {
  const w = window;
  if (!w.__labForget) {
    w.__labForget = "busy";
    const late = [];
    const settle = (what, work) => Promise.race([
      Promise.resolve().then(work).catch(() => {}),
      new Promise((r) => setTimeout(r, 3000, "late")),
    ]).then((r) => { if (r === "late") late.push(what); });
    const drop = (name) => new Promise((done) => {
      const r = indexedDB.deleteDatabase(name);
      r.onsuccess = r.onerror = r.onblocked = () => done();
    });
    Promise.all([
      settle("storage", () => { localStorage.clear(); sessionStorage.clear(); }),
      settle("service worker", async () => { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); }),
      settle("caches", async () => { for (const k of await caches.keys()) await caches.delete(k); }),
      // By name first, so a browser that won't list them still loses them.
      ...databases.map((name) => settle("database " + name, () => drop(name))),
      settle("other databases", async () => { for (const d of await indexedDB.databases()) await drop(d.name); }),
    ]).then(() => { w.__labForget = late.length ? "done but for " + late.join(", ") : "done"; });
  }
  return w.__labForget;
})(${JSON.stringify([LOCAL_DB_NAME, QUERY_CACHE_DB_NAME])})`;

/** Column names for `frames` rows (`[t, ...FRAME_COLUMNS]`). */
export const FRAME_COLUMNS = [
  "drawerTop",
  "snap",
  "innerHeight",
  "vvHeight",
  "vvOffsetTop",
  "vvScale",
  "scrollY",
  "focusedTop",
  "watchedTop",
  "vvPan",
] as const;

/** Follows another element's top in the frame trace (`watchedTop`). */
export const WATCH = `(selector) => {
  if (window.__lab) window.__lab.watch = selector;
  return document.querySelector(selector) !== null;
}`;

/**
 * Everything a step records about the page. Drains the recorder's events
 * and frames, so each step gets what happened since the last one.
 */
export const PROBE = `(() => {
  const lab = window.__lab;
  const vv = window.visualViewport;
  const r1 = (n) => Math.round(n * 10) / 10;
  const rect = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r1(r.x), y: r1(r.y), width: r1(r.width), height: r1(r.height), bottom: r1(r.bottom), right: r1(r.right) };
  };
  const describe = lab ? lab.describe : (el) => el && el.tagName;
  const scroller = (el) => el ? { scrollTop: Math.round(el.scrollTop), scrollHeight: el.scrollHeight, clientHeight: el.clientHeight, rect: rect(el) } : null;
  const drawer = document.querySelector("[data-workbench-drawer]");
  const a = document.activeElement;
  const nonText = ["button","checkbox","color","file","image","radio","range","reset","submit"];
  const isTextEntry = (el) => (el.tagName === "INPUT" && !nonText.includes(el.type)) || el.tagName === "TEXTAREA" || el.isContentEditable === true;
  const textEntry = !!a && isTextEntry(a);
  const fontSize = (el) => parseFloat(getComputedStyle(el).fontSize) || 0;
  const ar = a && a !== document.body ? a.getBoundingClientRect() : null;
  let hit = null;
  if (ar && ar.width > 0) {
    const el = document.elementFromPoint(ar.x + Math.min(ar.width / 2, 40), ar.y + ar.height / 2);
    hit = el === a || (el && a.contains(el)) ? "self" : describe(el);
  }
  const panel = document.querySelector("#sidebar-panel > [data-layer][data-active]");
  const bar = document.querySelector("[data-tab-bar]");
  const heading = panel ? panel.querySelector("h1, h2") : null;
  return {
    url: location.href,
    title: document.title,
    timeOrigin: performance.timeOrigin,
    installed: !!lab,
    labId: lab ? lab.id : null,
    updateOffered: (document.body.textContent || "").includes("Update ready"),
    innerWidth, innerHeight, outerWidth, outerHeight,
    devicePixelRatio,
    screen: { width: screen.width, height: screen.height, orientation: screen.orientation ? screen.orientation.type : null },
    visualViewport: vv ? { width: r1(vv.width), height: r1(vv.height), offsetTop: r1(vv.offsetTop), offsetLeft: r1(vv.offsetLeft), pageTop: r1(vv.pageTop), scale: +vv.scale.toFixed(3) } : null,
    scrollX: r1(scrollX), scrollY: r1(scrollY),
    document: { scrollWidth: document.documentElement.scrollWidth, scrollHeight: document.documentElement.scrollHeight, clientWidth: document.documentElement.clientWidth, clientHeight: document.documentElement.clientHeight },
    drawer: drawer ? { snap: drawer.getAttribute("data-snap"), rect: rect(drawer), message: (() => { const m = drawer.querySelector("[data-drawer-message]"); return m ? { text: m.textContent.trim().slice(0, 80), height: r1(m.getBoundingClientRect().height) } : null; })(), rowHit: (() => {
      // The resting row, whole width to tap: what a finger on its middle gets.
      if (drawer.getAttribute("data-snap") !== "peek") return null;
      const row = drawer.querySelector("[data-drawer-peek]");
      const r = row && row.getBoundingClientRect();
      if (!r || !r.height) return null;
      const el = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return el && drawer.contains(el) ? "self" : ((el && el.closest("[data-sonner-toast]")) ? "a toast: " + el.closest("[data-sonner-toast]").textContent.trim().slice(0, 40) : describe(el));
    })(), transform: getComputedStyle(drawer).transform, contentHeight: [...drawer.children].reduce((m, c) => Math.max(m, r1(c.getBoundingClientRect().height)), 0), ...(() => { const s = document.createElement("div"); s.style.cssText = "position:fixed;visibility:hidden;height:0;width:0;padding-top:var(--safe-top, 0px);padding-bottom:var(--safe-bottom, 0px);padding-left:var(--tab-bar-height, 0px)"; document.body.appendChild(s); const cs = getComputedStyle(s); const safe = { safeTop: parseFloat(cs.paddingTop) || 0, safeBottom: parseFloat(cs.paddingBottom) || 0, tabBar: parseFloat(cs.paddingLeft) || 0 }; s.remove(); return safe; })() } : null,
    activeElement: a && a !== document.body ? { describe: describe(a), textEntry, fontSize: fontSize(a), rect: rect(a), hit, value: "value" in a ? String(a.value).slice(0, 40) : null } : null,
    panel: panel ? { heading: heading ? heading.textContent.trim().slice(0, 60) : null, body: scroller(panel.querySelector("[data-panel-body]")), layer: scroller(panel) } : null,
    searchResults: scroller(document.querySelector("#search-results")),
    resultCount: document.querySelectorAll("[data-course-result]").length,
    calendar: scroller(document.querySelector("[data-calendar-scroll]")),
    pageHeading: (() => { const h = document.querySelector("h1"); return h ? h.textContent.trim().slice(0, 60) : null; })(),
    // The phone's tab bar: where it is, and which tabs say they're current.
    tabBar: bar ? { rect: rect(bar), hidden: getComputedStyle(bar).visibility === "hidden" || bar.getBoundingClientRect().height === 0, current: [...bar.querySelectorAll('a[aria-current="page"]')].map((t) => t.textContent.trim()) } : null,
    // Text fields iOS would zoom into (under 16px), shown or not yet tapped.
    smallFields: [...document.querySelectorAll('input, textarea, [contenteditable="true"]')].filter((el) => isTextEntry(el) && el.getBoundingClientRect().width > 0 && fontSize(el) < 16).map((el) => describe(el) + " at " + fontSize(el) + "px"),
    rail: (() => {
      const nav = document.querySelector('nav[aria-label="Sidebar tabs"]');
      if (!nav) return null;
      const cut = [...nav.querySelectorAll("button")].filter((b) => b.getBoundingClientRect().bottom > innerHeight + 1).map((b) => b.textContent.trim());
      let el = nav, scrolls = false;
      while (el && el !== document.body) {
        if (/auto|scroll/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight) { scrolls = true; break; }
        el = el.parentElement;
      }
      return { cut, scrolls };
    })(),
    events: lab ? lab.events.splice(0) : [],
    frames: lab ? lab.frames.splice(0) : [],
    errors: lab ? lab.errors.splice(0) : [],
  };
})()`;

/**
 * Where an element is, in the layout viewport's CSS pixels (what
 * `getBoundingClientRect` returns), with the visual viewport to convert it
 * to a point on the screen. `text` matches the element's aria-label or text.
 */
export const FIND = `(q) => {
  const vv = window.visualViewport;
  const viewport = { ...${PAN}, scale: vv ? vv.scale : 1, width: vv ? vv.width : innerWidth, height: vv ? vv.height : innerHeight };
  // On screen and not under anything (the keyboard's band, a list's edge).
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const x = r.x + r.width / 2, y = r.y + r.height / 2;
    if (y < viewport.offsetTop || y > viewport.offsetTop + viewport.height) return false;
    const hit = document.elementFromPoint(x, y);
    return !!hit && (hit === el || el.contains(hit));
  };
  const all = [...document.querySelectorAll(q.selector)];
  const matches = all.filter((el) => {
    if (q.visible && !visible(el)) return false;
    if (q.text === undefined) return true;
    const label = (el.getAttribute("aria-label") || el.textContent || "").trim();
    return q.exact ? label === q.text : label.includes(q.text);
  });
  const el = matches[q.index || 0];
  if (!el) return { found: false, count: matches.length, viewport };
  const r = el.getBoundingClientRect();
  return { found: true, count: matches.length, rect: { x: r.x, y: r.y, width: r.width, height: r.height }, viewport };
}`;

/** The visual viewport alone, to turn layout coordinates into screen ones. */
export const VIEWPORT = `(() => {
  const vv = window.visualViewport;
  return { ...${PAN}, scale: vv ? vv.scale : 1, width: vv ? vv.width : innerWidth, height: vv ? vv.height : innerHeight };
})()`;

/**
 * Arms a one-shot catcher for a calibration tap: the next touch anywhere is
 * recorded and swallowed before the app sees it, so tapping a known point on
 * the screen tells us where the page's origin sits (it moves with the
 * browser's toolbars).
 */
export const ARM_CALIBRATION = `(() => {
  const w = window;
  w.__labCalibration = null;
  const touch = ["pointerdown","pointerup","pointermove","pointercancel","touchstart","touchmove","touchend","touchcancel"];
  // What a browser may send after the touch ends, for a tap.
  const after = ["mousedown","mouseup","click"];
  const off = (types) => types.forEach((t) => removeEventListener(t, swallow, true));
  const swallow = (e) => {
    if (e.type === "touchstart" && !w.__labCalibration) {
      const t = e.changedTouches[0];
      const vv = w.visualViewport;
      w.__labCalibration = { x: t.clientX, y: t.clientY, ...${PAN}, scale: vv ? vv.scale : 1 };
    }
    if (e.cancelable) e.preventDefault();
    e.stopImmediatePropagation();
    // The tap's own mouse events come once each, if at all.
    if (after.includes(e.type)) removeEventListener(e.type, swallow, true);
    // Disarm as soon as the tap is over, so the next real tap gets through.
    if (e.type === "touchend" || e.type === "touchcancel") {
      off(touch);
      setTimeout(() => off(after), 400);
    }
  };
  touch.concat(after).forEach((t) => addEventListener(t, swallow, { capture: true, passive: false }));
  setTimeout(() => off(touch.concat(after)), 3000);
  return true;
})()`;

export const READ_CALIBRATION = "window.__labCalibration";
