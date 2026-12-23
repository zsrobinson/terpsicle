// Temporary: what moves /privacy's scroll in WebKit as it finishes loading.
import { devices, webkit } from "@playwright/test";
const BASE = "http://localhost:3000";
const b = await webkit.launch();
const tally = {};
for (const variant of ["as-is", "cached-font", "font-in-first"]) {
  let shown = 0;
  for (let i = 0; i < 24; i++) {
    const c = await b.newContext({ ...devices["iPhone 15"] });
    const p = await c.newPage();
    if (variant === "cached-font") {
      const html = await (await p.request.get(`${BASE}/privacy`)).text();
      const href = /href="([^"]+)"/.exec(/<link[^>]*rel="preload"[^>]*as="font"[^>]*>/.exec(html)[0])[1];
      await p.goto(`${BASE}/robots.txt`);
      await p.evaluate(async (h) => { await new FontFace("Geist", `url("${h}")`).load(); }, href);
    }
    let go; const held = new Promise((r) => { go = r; });
    await p.route("**/*", async (r) => { if (r.request().resourceType() === "script") await held; await r.continue().catch(() => {}); });
    await p.addInitScript(() => {
      window.H = []; window.CALLS = [];
      for (const name of ["scrollTo", "scrollBy", "scroll"]) { const was = window[name]; window[name] = (...a) => { CALLS.push([Math.round(performance.now()), name, JSON.stringify(a), new Error().stack?.split("\n").slice(1, 3).join(" < ").slice(-160)]); return was.apply(window, a); }; }
      let last = "";
      const f = () => { const li = document.querySelectorAll("article li")[1]; const s = `y${Math.round(scrollY)} doc${document.documentElement?.scrollHeight} li${li ? Math.round(li.getBoundingClientRect().height) : "-"} faces:${[...document.fonts].map((x) => x.status[0]).join("")} hyd${document.querySelector('[data-slot="app-bar"] [data-account-entry]') ? 1 : 0}`; if (s !== last) { last = s; H.push(`${Math.round(performance.now())} ${s}`); } requestAnimationFrame(f); };
      f();
    });
    await p.goto(`${BASE}/privacy`, { waitUntil: "commit" });
    await p.getByRole("heading", { level: 1 }).waitFor();
    if (variant === "font-in-first") await p.evaluate(async () => { await document.fonts.load('16px "Geist Variable"', "a"); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); });
    await p.waitForFunction(() => { scrollTo(0, 300); return Math.round(scrollY) === 300; });
    go();
    await p.waitForFunction(() => document.querySelector('[data-slot="app-bar"] [data-account-entry]'), null, { timeout: 20000 });
    await p.waitForTimeout(500);
    const r = await p.evaluate(() => ({ y: Math.round(scrollY), H, calls: CALLS.slice(-3), anchor: CSS.supports("overflow-anchor", "auto") }));
    const key = `${variant} → ${r.y}`; tally[key] = (tally[key] || 0) + 1;
    if (i === 0 || (r.y !== 300 && shown++ < 3)) console.log(key, "anchor", r.anchor, "\n  " + r.H.slice(-10).join("\n  "), "\n  calls", JSON.stringify(r.calls));
    await c.close();
  }
}
console.log("TALLY", JSON.stringify(tally, null, 1));
await b.close();
