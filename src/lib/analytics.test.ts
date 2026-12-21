import { IDBFactory } from "fake-indexeddb";
import type { CaptureResult } from "posthog-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NO_AUTOCAPTURE_ROUTES } from "~/core/analytics";
import { POSTHOG_ORIGIN } from "~/core/analytics/origin";
import { analyticsEnabled, onTrack, track } from "./analytics";
import { parseClientConfig } from "./config";
import {
  analyticsContext,
  pagePrivateText,
  posthogOptions,
} from "./posthog-options";

const production = {
  mode: "production",
  dataSource: "live",
  posthogToken: "phc_test",
} as const;

describe("analyticsEnabled", () => {
  it("is on for live data on the real site", () => {
    expect(analyticsEnabled(production, "terpsicle.com")).toBe(true);
  });

  it.each([
    [
      "mock data",
      { ...production, dataSource: "mock" as const },
      "terpsicle.com",
    ],
    ["dev", { ...production, mode: "development" }, "terpsicle.com"],
    ["tests", { ...production, mode: "test" }, "terpsicle.com"],
    ["no token", { ...production, posthogToken: undefined }, "terpsicle.com"],
    ["localhost", production, "localhost"],
    ["127.0.0.1", production, "127.0.0.1"],
    ["PR previews", production, "pr-12-terpsicle.zsrobinson.workers.dev"],
    ["www (it redirects anyway)", production, "www.terpsicle.com"],
  ])("is off for %s", (_, config, hostname) => {
    expect(analyticsEnabled(config, hostname)).toBe(false);
  });
});

describe("onTrack", () => {
  afterEach(() => onTrack(null));

  it("hears every event, with PostHog off", () => {
    const heard: [string, object][] = [];
    onTrack((event, properties) => heard.push([event, properties]));
    track("sidebar_collapsed", {});
    track("tab_opened", { tab: "search", via: "click" });
    expect(heard).toEqual([
      ["sidebar_collapsed", {}],
      ["tab_opened", { tab: "search", via: "click" }],
    ]);
    onTrack(null);
    track("sidebar_collapsed", {});
    expect(heard).toHaveLength(2);
  });
});

describe("parseClientConfig", () => {
  it("defaults to live data from /data", () => {
    expect(parseClientConfig({ MODE: "production" })).toEqual({
      mode: "production",
      dataSource: "live",
      dataBaseUrl: "/data",
      posthogToken: undefined,
      swDev: false,
    });
  });

  it("names the bad variable", () => {
    expect(() =>
      parseClientConfig({ MODE: "mock", VITE_DATA_SOURCE: "fixtures" }),
    ).toThrow(/VITE_DATA_SOURCE/);
  });
});

describe("posthogOptions", () => {
  const options = posthogOptions(() => ["Therapy"]);
  const send = (event: string, properties: Record<string, unknown>) => {
    const before = options.before_send;
    if (typeof before !== "function") throw new Error("no before_send");
    const input: CaptureResult = { uuid: "u", event, properties };
    return before(input);
  };

  it("stays anonymous and skips surveys", () => {
    expect(options).toMatchObject({
      person_profiles: "identified_only",
      api_host: "https://rabbit.zsrobinson.com",
      cookieless_mode: "always",
      persistence: "memory",
      disable_persistence: true,
      capture_pageview: "history_change",
      capture_pageleave: true,
      capture_exceptions: true,
      capture_performance: { web_vitals: true, web_vitals_attribution: false },
      mask_all_text: true,
      disable_surveys: true,
    });
  });

  it("keeps autocapture off private elements and private pages", () => {
    const autocapture = options.autocapture;
    if (typeof autocapture !== "object") throw new Error("no autocapture");
    expect(autocapture.css_selector_ignorelist).toContain("[data-private]");
    expect(autocapture.css_selector_ignorelist).toContain("[data-feedback-ui]");
    expect(autocapture.capture_copied_text).toBe(false);
    for (const route of NO_AUTOCAPTURE_ROUTES)
      expect(
        autocapture.url_ignorelist?.some((pattern) =>
          `https://terpsicle.com${route}`.match(pattern),
        ),
      ).toBe(true);
  });

  it("keeps rage and dead clicks under the same private selectors and routes", () => {
    for (const config of [options.rageclick, options.capture_dead_clicks]) {
      if (typeof config !== "object") throw new Error("no click settings");
      expect(config.css_selector_ignorelist).toEqual(
        expect.arrayContaining([
          "[data-private]",
          "[data-feedback-ui]",
          ".ph-no-autocapture",
          "[data-ph-no-autocapture]",
        ]),
      );
    }
    for (const event of ["$dead_click", "$rageclick"]) {
      for (const route of NO_AUTOCAPTURE_ROUTES)
        expect(
          send(event, { $current_url: `https://terpsicle.com${route}/x` }),
        ).toBeNull();
      expect(
        send(event, {
          $el_text: "Therapy",
          $elements: [
            { attr__href: "/schedule?plan=private", $el_text: "Therapy" },
          ],
        })?.properties,
      ).toEqual({
        $geoip_disable: true,
        $elements: [{ attr__href: "/schedule?plan=shared" }],
      });
    }
  });

  it("scrubs share links and private text before sending", () => {
    expect(
      send("$pageview", {
        $current_url: "https://terpsicle.com/schedule?plan=eJyrVk",
      })?.properties,
    ).toEqual({
      $geoip_disable: true,
      $current_url: "https://terpsicle.com/schedule?plan=shared",
    });
    expect(
      send("$autocapture", { $el_text: "Therapy", $event_type: "click" })
        ?.properties,
    ).toEqual({ $geoip_disable: true, $event_type: "click" });
  });
});

describe("analytics context", () => {
  it.each([
    [390, "phone"],
    [768, "tablet"],
    [1024, "desktop"],
  ])("uses the app layout at %ipx", (width, viewport) => {
    const root = document.documentElement;
    const media = vi.spyOn(window, "matchMedia").mockImplementation(
      (query) =>
        ({
          matches:
            query === "(display-mode: standalone)" ||
            width <= Number(query.match(/max-width: ([.0-9]+)px/)?.[1]),
        }) as MediaQueryList,
    );
    root.setAttribute("data-boot-account", "in");
    root.classList.add("dark");
    try {
      expect(analyticsContext()).toEqual({
        app_version: "dev",
        viewport,
        theme: "dark",
        signed_in: true,
        installed: true,
      });
    } finally {
      media.mockRestore();
      root.removeAttribute("data-boot-account");
      root.classList.remove("dark");
    }
  });
});

describe("cookieless capture", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    localStorage.clear();
    sessionStorage.clear();
  });

  it("clears old keys and writes no cookies or web storage, even at startup", async () => {
    vi.useFakeTimers();
    const db = new IDBFactory();
    vi.stubGlobal("indexedDB", db);
    const open = vi.spyOn(db, "open");
    const remove = vi.spyOn(db, "deleteDatabase");
    // Remote requests are disabled. Preloading a response still runs the
    // SDK's real config callback on startup.
    const config = vi.fn(() => ({
      hasFeatureFlags: false,
      autocapture_opt_out: false,
      elementsChainAsString: true,
    }));
    vi.stubGlobal("_POSTHOG_REMOTE_CONFIG", {
      [production.posthogToken]: {
        get config() {
          return config();
        },
      },
    });
    localStorage.setItem("ph_old_posthog", "old");
    localStorage.setItem("ph_debug", "true");
    localStorage.setItem("terpsicle:theme", "dark");
    sessionStorage.setItem("ph_old", "old");
    const cookie = vi.spyOn(document, "cookie", "set");
    const local = vi.spyOn(localStorage, "setItem");
    vi.spyOn(window.navigator, "webdriver", "get").mockReturnValue(false);
    vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
    );
    // Like a browser's own fetch: called as a method of anything but the
    // window, it throws. The SDK's unbundled files did exactly that, so
    // nothing left the page until it closed.
    const sent: string[] = [];
    vi.stubGlobal("fetch", function (this: unknown, url: unknown) {
      if (this !== undefined && this !== globalThis)
        throw new TypeError("Illegal invocation");
      sent.push(String(url));
      return Promise.resolve(new Response("{}"));
    });
    vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    vi.spyOn(XMLHttpRequest.prototype, "send").mockImplementation(() => {});
    const tab = vi.spyOn(sessionStorage, "setItem");
    const { startPostHog } = await import("./posthog-client");
    const sdk = startPostHog(production.posthogToken);
    const capture = vi.spyOn(sdk, "capture");
    await vi.runAllTimersAsync();
    expect(config).toHaveBeenCalled();
    // The first page view goes out on the SDK's own timer, not at unload.
    expect(sent.some((url) => url.startsWith(`${POSTHOG_ORIGIN}/e/`))).toBe(
      true,
    );
    const event = sdk.capture("sidebar_collapsed");
    const error = sdk.captureException(new TypeError("Therapy"));
    expect(error?.properties.$exception_list).toEqual([{ type: "TypeError" }]);
    expect(sdk.exceptionObserver?.isEnabled).toBe(true);
    expect(sdk.webVitalsAutocapture?.allowedMetrics).toEqual([
      "LCP",
      "INP",
      "CLS",
    ]);
    expect(
      sdk.deadClicksAutocapture?.lazyLoadedDeadClicksAutocapture,
    ).toBeDefined();
    expect(sdk.sessionRecording).toBeUndefined();
    expect(sdk.historyAutocapture?.isEnabled).toBe(true);
    expect(sdk.autocapture?.isEnabled).toBe(true);
    expect(capture.mock.calls[0]?.[0]).toBe("$pageview");
    expect(event?.properties).toMatchObject({
      $cookieless_mode: true,
      distinct_id: "$posthog_cookieless",
      app_version: "dev",
      viewport: expect.any(String),
      signed_in: false,
      installed: false,
      theme: "light",
    });
    for (const result of [capture.mock.results[0]?.value, event, error]) {
      expect(result?.properties.$geoip_disable).toBe(true);
      for (const key of [
        "$screen_height",
        "$screen_width",
        "$viewport_height",
        "$viewport_width",
      ])
        expect(result?.properties).not.toHaveProperty(key);
    }
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("pagehide"));
    await vi.runAllTimersAsync();
    expect(document.cookie).toBe("");
    expect(open).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    expect(await db.databases()).toEqual([]);
    expect(cookie).not.toHaveBeenCalled();
    expect(local).not.toHaveBeenCalled();
    expect(tab).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(1);
    expect(localStorage.getItem("terpsicle:theme")).toBe("dark");
    expect(sessionStorage.length).toBe(0);
  });
});

describe("session recordings", () => {
  it("are off in PostHog's settings", () => {
    expect(posthogOptions(() => []).disable_session_recording).toBe(true);
  });

  it("never send data, even if the PostHog project turns them on", () => {
    const before = posthogOptions(() => []).before_send;
    if (typeof before !== "function") throw new Error("no before_send");
    expect(
      before({
        uuid: "u",
        event: "$snapshot",
        properties: { $snapshot_data: [{ type: 2 }] },
      }),
    ).toBeNull();
  });

  it("are never started or turned back on anywhere in the app", () => {
    const sources = import.meta.glob<string>(
      ["/src/**/*.{ts,tsx}", "!/src/**/*.test.{ts,tsx}"],
      { query: "?raw", import: "default", eager: true },
    );
    expect(Object.keys(sources).length).toBeGreaterThan(100);
    const turnsOn =
      /\.startSessionRecording\s*\(|disable_session_recording\s*:(?!\s*true\b)/;
    expect(
      Object.entries(sources)
        .filter(([, text]) => turnsOn.test(text))
        .map(([file]) => file),
    ).toEqual([]);
  });
});

describe("pagePrivateText", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("reads text, labels and values of private elements only", () => {
    document.body.innerHTML = `
      <button aria-label="Edit Therapy"><span data-private>Therapy</span> Tu 3pm</button>
      <div data-private><p>Jane Doe</p><p>jd@umd.edu</p></div>
      <img data-private alt="Jane's picture" src="x.png">
      <input data-private value="Gym">
      <p>Public</p>`;
    expect(
      pagePrivateText()
        .map((t) => t.trim())
        .filter(Boolean),
    ).toEqual(["Therapy", "Jane Doe", "jd@umd.edu", "Jane's picture", "Gym"]);
  });
});
