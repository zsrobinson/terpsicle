// Safari in the iOS Simulator, driven through Appium's XCUITest driver: page
// scripts run over Safari's Web Inspector (Appium's web context), while taps,
// drags and typing are XCTest touches on the screen and keys on the software
// keyboard (the Simulator's hardware keyboard is disconnected), so Safari's
// own scrolling, rubber-banding, zoom-on-focus, keyboard and toolbars are
// what's under test. Talks WebDriver over HTTP; the Appium server comes
// from the workflow (APPIUM_URL, default http://127.0.0.1:4723).

import { type ChildProcess, execFile, spawn } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import {
  calibrate,
  type Device,
  forget,
  mappingHolds,
  type Point,
  type ScreenMapping,
  type SwipeIntent,
  toScreen,
} from "../device";
import { ARM_CALIBRATION, READ_CALIBRATION } from "../page-scripts";

const run = promisify(execFile);

interface WebDriverError {
  error: string;
  message: string;
}

/**
 * One WebDriver call. Plain `http`, not fetch: creating the first session
 * builds WebDriverAgent, which outlasts fetch's five-minute wait for headers.
 */
function request<T>(
  method: "GET" | "POST" | "DELETE",
  url: string,
  body?: unknown,
  /** Gives up after this long; none by default. */
  limitMs?: number,
): Promise<{ value: T | WebDriverError }> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const req = http.request(
      url,
      {
        method,
        headers: {
          "content-type": "application/json",
          ...(payload ? { "content-length": Buffer.byteLength(payload) } : {}),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
          } catch (error) {
            reject(error);
          }
        });
        res.on("error", reject);
      },
    );
    req.on("error", reject);
    if (limitMs !== undefined) {
      const timer = setTimeout(
        () =>
          req.destroy(
            new Error(`no answer from Appium in ${limitMs / 60_000} min`),
          ),
        limitMs,
      );
      req.on("close", () => clearTimeout(timer));
    }
    if (payload) req.write(payload);
    req.end();
  });
}

function failure(value: unknown): WebDriverError | null {
  return value &&
    typeof value === "object" &&
    "error" in value &&
    typeof value.error === "string"
    ? (value as WebDriverError)
    : null;
}

class WebDriver {
  constructor(
    private readonly base: string,
    readonly id: string,
  ) {}

  static async start(
    base: string,
    capabilities: Record<string, unknown>,
  ): Promise<WebDriver> {
    const { value } = await request<{ sessionId?: string }>(
      "POST",
      `${base}/session`,
      { capabilities: { alwaysMatch: capabilities } },
      // WebDriverAgent's own launch limit (wdaLaunchTimeout) and a minute:
      // past it the request is stuck, not slow. Run 51070033258's second
      // attempt sat 38 min, to the job's cancel, after the first said the
      // Simulator hadn't booted.
      16 * 60_000,
    );
    const error = failure(value);
    if (error || !("sessionId" in value) || !value.sessionId)
      throw new Error(`Appium session failed: ${error?.message}`);
    return new WebDriver(base, value.sessionId);
  }

  async send<T>(
    method: "GET" | "POST" | "DELETE",
    path: string,
    body?: unknown,
  ): Promise<T> {
    const { value } = await request<T>(
      method,
      `${this.base}/session/${this.id}${path}`,
      body,
    );
    const error = failure(value);
    if (error)
      throw new Error(`${method} ${path}: ${error.error}: ${error.message}`);
    return value as T;
  }
}

export async function iosDevice(): Promise<Device> {
  const base = process.env.APPIUM_URL ?? "http://127.0.0.1:4723";
  const capabilities = {
    platformName: "iOS",
    browserName: "Safari",
    "appium:automationName": "XCUITest",
    "appium:deviceName": process.env.IOS_DEVICE ?? "iPhone 16",
    ...(process.env.IOS_VERSION
      ? { "appium:platformVersion": process.env.IOS_VERSION }
      : {}),
    ...(process.env.IOS_UDID ? { "appium:udid": process.env.IOS_UDID } : {}),
    // The software keyboard, as on a phone.
    "appium:connectHardwareKeyboard": false,
    "appium:newCommandTimeout": 900,
    // A runner's first boot of the Simulator can take past Appium's two
    // minutes (run 51070033258: "did not finish booting within 120000ms").
    "appium:simulatorStartupTimeout": 300_000,
    // The first session builds WebDriverAgent.
    "appium:wdaLaunchTimeout": 900_000,
    "appium:wdaConnectionTimeout": 900_000,
    "appium:webviewConnectTimeout": 60_000,
    "appium:safariInitialUrl": "about:blank",
    ...(process.env.WDA_PATH
      ? {
          "appium:usePreinstalledWDA": true,
          "appium:prebuiltWDAPath": process.env.WDA_PATH,
        }
      : {}),
  };
  // The Simulator sometimes misses its first WebDriverAgent launch.
  let driver: WebDriver | null = null;
  for (let attempt = 1; !driver; attempt++) {
    try {
      driver = await WebDriver.start(base, capabilities);
    } catch (error) {
      if (attempt >= 3) throw error;
      console.error(`Appium session attempt ${attempt} failed: ${error}`);
    }
  }
  const phone = new SimulatorSafari(driver);
  await phone.setUp();
  return phone;
}

class SimulatorSafari implements Device {
  readonly engine = "ios" as const;
  readonly real = true;
  private web = "";
  private context = "";
  private mapping: ScreenMapping | null = null;
  /** The page's `innerHeight` when `mapping` was measured. */
  private measuredAt = 0;
  private recorder: ChildProcess | null = null;
  private video: string | null = null;
  private udid = "";
  private begun = false;
  private tipClosed = false;

  constructor(private readonly driver: WebDriver) {}

  async setUp(): Promise<void> {
    this.web = await this.driver.send<string>("GET", "/context");
    this.context = this.web;
    const caps = await this.driver.send<Record<string, unknown>>("GET", "");
    this.udid = String(caps["appium:udid"] ?? caps.udid ?? "booted");
    await this.driver.send("POST", "/orientation", {
      orientation: "PORTRAIT",
    });
  }

  private async use(context: "native" | "web"): Promise<void> {
    if (context === "web") {
      // Safari's page shows up as a new web context after some navigations.
      const contexts = await this.driver.send<string[]>("GET", "/contexts");
      if (!contexts.includes(this.web))
        this.web =
          contexts.filter((c) => c !== "NATIVE_APP").at(-1) ?? this.web;
    }
    const name = context === "web" ? this.web : "NATIVE_APP";
    if (this.context === name) return;
    await this.driver.send("POST", "/context", { name });
    this.context = name;
  }

  async describe(): Promise<string> {
    const caps = await this.driver.send<Record<string, unknown>>("GET", "");
    const name = caps["appium:deviceName"] ?? caps.deviceName;
    const version = caps["appium:platformVersion"] ?? caps.platformVersion;
    return `${name} Simulator, iOS ${version}, Safari (XCUITest touches, software keyboard)`;
  }

  async begin(url: string, video: string | null): Promise<void> {
    this.mapping = null;
    if (video) await this.startRecording(`${video}.mp4`);
    await forget(this, url);
    await this.navigate(url);
    if (!this.begun) await this.closeTip(20_000);
    this.begun = true;
  }

  private async startRecording(file: string): Promise<void> {
    this.recorder = spawn(
      "xcrun",
      [
        "simctl",
        "io",
        this.udid,
        "recordVideo",
        "--codec=h264",
        "--force",
        file,
      ],
      { stdio: "ignore" },
    );
    this.video = file;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }

  async end(): Promise<string | null> {
    const recorder = this.recorder;
    const video = this.video;
    this.recorder = null;
    this.video = null;
    if (!recorder || !video) return null;
    recorder.kill("SIGINT");
    const exited = await new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => resolve(false), 20_000);
      recorder.once("exit", () => {
        clearTimeout(timer);
        resolve(true);
      });
    });
    if (exited) return video;
    // `simctl io recordVideo` can hang finalizing: a recorder left running
    // holds the Simulator's screen, so no later scenario records, and keeps
    // the run's process alive after its report (run 51024137952 sat until
    // the job's time ran out). What it wrote before it hung is kept: in run
    // 51060661122 that was the first 15 s of first-load, and it played.
    recorder.kill("SIGKILL");
    const wrote = existsSync(video) ? statSync(video).size : 0;
    console.error(
      `  the recording didn't finish; it was stopped${wrote > 0 ? " (kept what it had, which may end early)" : ""}`,
    );
    return wrote > 0 ? video : null;
  }

  async evaluate<T>(expression: string): Promise<T> {
    await this.use("web");
    // As a string: Safari's remote automation drops parts of richer values.
    const json = await this.driver.send<string | null>(
      "POST",
      "/execute/sync",
      { script: `return JSON.stringify(${expression});`, args: [] },
    );
    return (json === null || json === undefined ? null : JSON.parse(json)) as T;
  }

  async navigate(url: string): Promise<void> {
    await this.use("web");
    await this.driver.send("POST", "/url", { url });
  }

  async back(): Promise<void> {
    await this.use("native");
    // Safari's own button, by its accessibility id: iOS 18's toolbar and
    // iOS 26's. A toolbar that has collapsed has none; then history.
    const button = await this.element("accessibility id", "BackButton");
    if (button) await this.click(button);
    else await this.evaluate("(history.back(), true)");
  }

  private async screenSize(): Promise<{ width: number; height: number }> {
    await this.use("native");
    return this.driver.send<{ width: number; height: number }>(
      "GET",
      "/window/rect",
    );
  }

  /** A tap at a screen point, through XCTest. */
  private async press(at: Point): Promise<void> {
    await this.use("native");
    await this.driver.send("POST", "/execute/sync", {
      script: "mobile: tap",
      args: [{ x: at.x, y: at.y }],
    });
  }

  /**
   * A drag at a steady speed, through XCTest. The press before it is short
   * enough not to read as a long press (which selects text).
   */
  private async drag(from: Point, to: Point, ms: number): Promise<void> {
    await this.use("native");
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    await this.driver.send("POST", "/execute/sync", {
      script: "mobile: dragFromToWithVelocity",
      args: [
        {
          fromX: from.x,
          fromY: from.y,
          toX: to.x,
          toY: to.y,
          pressDuration: 0.05,
          holdDuration: 0.05,
          velocity: Math.max(100, (distance / Math.max(ms, 1)) * 1000),
        },
      ],
    });
  }

  /**
   * Safari 26's own tip about its toolbar, a card over the page's foot that
   * stays until it's closed. It comes a while after the first page.
   */
  private async closeTip(wait = 0): Promise<void> {
    if (this.tipClosed) return;
    await this.use("native");
    const tip = await this.awaitElement(
      "-ios predicate string",
      'type == "XCUIElementTypeStaticText" AND label BEGINSWITH "View Bookmarks"',
      wait,
    );
    if (!tip) return;
    const { x, y, width } = await this.driver.send<{
      x: number;
      y: number;
      width: number;
    }>("GET", `/element/${tip}/rect`);
    const close = await this.element(
      "-ios predicate string",
      'type == "XCUIElementTypeButton" AND label ==[c] "close"',
    );
    if (close) await this.click(close);
    // Its × has no name to find it by: it's at the end of the title's line.
    else {
      const screen = await this.screenSize();
      await this.press({
        x: Math.min(x + width + 40, screen.width - 38),
        y: y + 8,
      });
    }
    await new Promise((resolve) => setTimeout(resolve, 800));
    this.tipClosed = !(await this.element(
      "-ios predicate string",
      'type == "XCUIElementTypeStaticText" AND label BEGINSWITH "View Bookmarks"',
    ));
    console.error(`Safari's tip ${this.tipClosed ? "closed" : "is still up"}`);
  }

  /** As on Android (devices/android.ts): one tap tells us the page's origin. */
  private async calibrate(): Promise<ScreenMapping> {
    await this.closeTip();
    const { width, height } = await this.screenSize();
    const at = { x: Math.round(width / 2), y: Math.round(height * 0.45) };
    await this.evaluate(ARM_CALIBRATION);
    await this.press(at);
    let seen:
      | (Point & { offsetTop: number; offsetLeft: number; scale: number })
      | null = null;
    for (let i = 0; i < 20 && !seen; i++) {
      await new Promise((resolve) => setTimeout(resolve, 150));
      seen = await this.evaluate(READ_CALIBRATION);
    }
    if (!seen) throw new Error("the calibration tap never reached the page");
    // Points are CSS pixels in Safari at 1× zoom.
    // Let the catcher disarm before the next tap (page-scripts.ts).
    await new Promise((resolve) => setTimeout(resolve, 600));
    this.mapping = calibrate(at, seen, 1);
    return this.mapping;
  }

  private async screenPoint(at: Point): Promise<Point> {
    const tall = await this.evaluate<number>("innerHeight");
    if (!this.mapping || !mappingHolds(this.measuredAt, tall)) {
      await this.calibrate();
      this.measuredAt = tall;
    }
    return toScreen(at, this.mapping ?? (await this.calibrate()));
  }

  async tap(at: Point): Promise<void> {
    await this.press(await this.screenPoint(at));
  }

  /**
   * A touch that moves from the instant it lands, as W3C pointer actions
   * (WebDriverAgent replays them as one XCTest event path), for Safari's
   * Back: a screen-edge pan. Sent as a drag (a press, then the move), Safari
   * took it as Back in 1 of 4 runs (2026-09-29 to 10-03) and handed it to
   * the page in the rest.
   */
  private async flick(from: Point, to: Point, ms: number): Promise<void> {
    await this.use("native");
    const steps = 6;
    const moves = Array.from({ length: steps }, (_, i) => ({
      type: "pointerMove",
      duration: Math.round(ms / steps),
      x: Math.round(from.x + ((to.x - from.x) * (i + 1)) / steps),
      y: Math.round(from.y + ((to.y - from.y) * (i + 1)) / steps),
    }));
    await this.driver.send("POST", "/actions", {
      actions: [
        {
          type: "pointer",
          id: "finger",
          parameters: { pointerType: "touch" },
          actions: [
            { type: "pointerMove", duration: 0, x: from.x, y: from.y },
            { type: "pointerDown", button: 0 },
            ...moves,
            { type: "pointerUp", button: 0 },
          ],
        },
      ],
    });
    await this.driver.send("DELETE", "/actions");
  }

  async swipe(
    from: Point,
    to: Point,
    ms: number,
    intent: SwipeIntent,
  ): Promise<void> {
    const a = await this.screenPoint(from);
    const b = await this.screenPoint(to);
    if (intent === "edge") await this.flick(a, b, ms);
    else await this.drag(a, b, ms);
  }

  /** The id of an element found by `using`/`value`, or null. */
  private async element(using: string, value: string): Promise<string | null> {
    try {
      const found = await this.driver.send<Record<string, string>>(
        "POST",
        "/element",
        { using, value },
      );
      return Object.values(found)[0] ?? null;
    } catch {
      return null;
    }
  }

  private async click(id: string): Promise<void> {
    await this.driver.send("POST", `/element/${id}/click`, {});
  }

  /**
   * Polls for an element: on a busy runner the Simulator can be seconds
   * behind (its screenshots lag the page), so the keyboard, or a plane it
   * switched to, may not be in the accessibility tree yet.
   */
  private async awaitElement(
    using: string,
    value: string,
    ms: number,
  ): Promise<string | null> {
    const until = Date.now() + ms;
    for (;;) {
      const id = await this.element(using, value);
      if (id || Date.now() >= until) return id;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }

  async type(text: string): Promise<void> {
    await this.use("native");
    if (
      !(await this.awaitElement("class name", "XCUIElementTypeKeyboard", 5000))
    )
      throw new Error(
        `the keyboard didn't come up to type "${text}" (nothing took focus?)`,
      );
    for (const char of text) {
      // A tap on the software keyboard's key. When it isn't showing: shift,
      // for a letter showing in the other case (a sentence's first letter
      // has the keys in capitals, and after it they're small again), or
      // the "123"/"ABC" key, between the letters and numbers planes.
      const name = char === " " ? "space" : char;
      const other =
        char === char.toUpperCase() ? char.toLowerCase() : char.toUpperCase();
      let key = await this.awaitElement("accessibility id", name, 1000);
      for (let i = 0; !key && i < 3; i++) {
        const shift =
          other !== char && (await this.element("accessibility id", other))
            ? await this.element("accessibility id", "shift")
            : null;
        const plane =
          shift ??
          (await this.element(
            "-ios predicate string",
            'type == "XCUIElementTypeKey" AND (name == "more" OR name CONTAINS[c] "numbers" OR name CONTAINS[c] "letters")',
          ));
        if (!plane) break;
        await this.click(plane);
        key = await this.awaitElement("accessibility id", name, 3000);
      }
      if (!key) throw new Error(`no "${char}" key on the keyboard`);
      await this.click(key);
    }
  }

  async keyboardShown(): Promise<boolean | null> {
    await this.use("native");
    try {
      const keyboards = await this.driver.send<unknown[]>("POST", "/elements", {
        using: "class name",
        value: "XCUIElementTypeKeyboard",
      });
      return keyboards.length > 0;
    } catch {
      return null;
    }
  }

  async hideKeyboard(): Promise<void> {
    if (!(await this.keyboardShown())) return;
    await this.use("native");
    // Safari's bar over the keyboard has Done; a person taps that.
    try {
      const done = await this.driver.send<Record<string, string>>(
        "POST",
        "/element",
        { using: "accessibility id", value: "Done" },
      );
      await this.driver.send(
        "POST",
        `/element/${Object.values(done)[0]}/click`,
        {},
      );
    } catch {
      await this.driver.send("POST", "/execute/sync", {
        script: "mobile: hideKeyboard",
        args: [{}],
      });
    }
  }

  async rotate(orientation: "portrait" | "landscape"): Promise<void> {
    await this.use("native");
    await this.driver.send("POST", "/orientation", {
      orientation: orientation.toUpperCase(),
    });
    this.mapping = null;
  }

  async screenshot(): Promise<Buffer> {
    // simctl's is the whole screen at full resolution, keyboard included.
    try {
      const file = path.join(tmpdir(), `mobile-lab-${process.pid}.png`);
      await run("xcrun", ["simctl", "io", this.udid, "screenshot", file]);
      return await readFile(file);
    } catch {
      // Not on the Mac running the Simulator: WebDriverAgent's screenshot.
    }
    const png = await this.driver.send<string>("GET", "/screenshot");
    return Buffer.from(png, "base64");
  }

  async close(): Promise<void> {
    await this.end();
    await this.driver.send("DELETE", "").catch(() => undefined);
  }
}
