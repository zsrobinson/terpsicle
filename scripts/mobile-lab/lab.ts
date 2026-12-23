// A scenario's view of the phone: find things on the page, touch them, and
// record a step (screenshot + probe + checks) after each action.

import { mkdirSync } from "node:fs";
import path from "node:path";
import {
  type Check,
  type Probe,
  type StepContext,
  stepChecks,
  traceChecks,
} from "./checks";
import {
  type Device,
  type Point,
  type SwipeIntent,
  toVisual,
  type Viewport,
} from "./device";
import { pageProcessMemory } from "./host-memory";
import { cornerColor, saveImage } from "./media";
import { call, FIND, INSTALL, PROBE, WATCH } from "./page-scripts";

/** An element on the page: a CSS selector, optionally narrowed by label. */
export interface Target {
  selector: string;
  /** Matches aria-label, else text content (substring unless `exact`). */
  text?: string;
  exact?: boolean;
  index?: number;
  /** Only elements whose middle is on screen and not covered. */
  visible?: boolean;
}

export interface Action {
  t: number;
  type: string;
  detail: Record<string, unknown>;
}

export interface Step {
  index: number;
  name: string;
  /** Milliseconds since the scenario started. */
  t: number;
  screenshot: string | null;
  keyboard: boolean | null;
  /** The engine's page processes on the host (webkit, chromium, ios). */
  memory?: { processes: number; rssMb: number; largestMb: number } | null;
  actions: Action[];
  checks: Check[];
  probe: Probe | null;
  error?: string;
}

export interface StepOptions {
  /** The drawer should be at rest: check it sits at its snap. */
  settled?: boolean;
  /** This page scrolls (Reviews, the marketing page): only a workbench's
   * window has to stay put. */
  pageScrolls?: boolean;
  /** Extra checks for this step. */
  expect?: (probe: Probe) => Check[];
  /** The phone's status bar should be drawn on the page's own paper. */
  statusBar?: boolean;
  /** Skip the screenshot (bursts that only need the probe). */
  noScreenshot?: boolean;
}

/** Thrown by a scenario that can't mean anything on this deployment. */
export class Skip extends Error {}

/** The scheduler is up: its drawer and its calendar. */
const SHELL =
  "!!document.querySelector('[data-workbench-drawer]') && !!document.querySelector('[data-calendar-scroll]')";

export class Lab {
  readonly steps: Step[] = [];
  private actions: Action[] = [];
  private labId = "";
  private readonly started = Date.now();

  constructor(
    readonly device: Device,
    readonly url: string,
    private readonly dir: string,
    /** Off only to test whether screenshots themselves cause a problem. */
    private readonly screenshots = true,
  ) {
    mkdirSync(dir, { recursive: true });
  }

  private log(type: string, detail: Record<string, unknown> = {}): void {
    this.actions.push({ t: Date.now() - this.started, type, detail });
  }

  /** Installs the recorder; the first install is the load we compare to. */
  async install(): Promise<void> {
    const { fresh, id } = await this.device.evaluate<{
      fresh: boolean;
      id: string;
    }>(INSTALL);
    if (!this.labId) this.labId = id;
    else if (fresh) this.log("reinstalled after a reload", { id });
  }

  /** Waits for the app shell and the drawer, then starts recording. */
  // (A minute: Safari has sat 30 s on a page that hadn't begun to arrive.)
  async ready(timeout = 60_000): Promise<void> {
    const ok = await this.waitFor(SHELL, timeout, "the app shell");
    if (!ok) {
      // Safari has sat on the last page (the lab's /robots.txt) for over a
      // minute after being sent here, twice in some 60 scenarios
      // (2026-12-21), and then came. Asked once more rather than losing the
      // scenario; the action log says so.
      const stuck = await this.device.evaluate<boolean>(
        "location.pathname === '/robots.txt'",
      );
      if (!stuck) throw new Error("the app didn't load");
      this.log("navigated again", { after: timeout });
      await this.device.navigate(this.url);
      if (!(await this.waitFor(SHELL, timeout, "the app shell")))
        throw new Error("the app didn't load, asked twice");
    }
    await this.install();
  }

  /**
   * Waits for a page of its own kind (not the scheduler) to be up, then
   * starts recording. Also after a move that may load a page afresh (sign-in,
   * the marketing page's links into the app before their code is here): what
   * comes next is compared with this load.
   */
  async arrive(selector: string, what: string, timeout = 30_000) {
    const ok = await this.waitFor(
      `document.querySelector(${JSON.stringify(selector)})`,
      timeout,
      what,
    );
    if (!ok) throw new Error(`${what} didn't come`);
    this.labId = "";
    await this.install();
  }

  /** Follows an element's top in the frame trace (page-scripts.ts, WATCH). */
  async watch(selector: string): Promise<void> {
    await this.device.evaluate(call(WATCH, selector));
  }

  /** The phone's own Back. */
  async back(): Promise<void> {
    this.log(
      "back",
      (await this.device.whereKeysGo?.().catch(() => null)) ?? {},
    );
    await this.device.back();
  }

  async wait(ms: number): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, ms));
  }

  /** Polls a page expression until it's truthy. */
  async waitFor(
    expression: string,
    timeout: number,
    what: string,
  ): Promise<boolean> {
    const until = Date.now() + timeout;
    while (Date.now() < until) {
      try {
        if (await this.device.evaluate<boolean>(`!!(${expression})`))
          return true;
      } catch {
        // Mid-navigation; try again.
      }
      await this.wait(200);
    }
    this.log("timeout", { waitingFor: what, ms: timeout });
    return false;
  }

  async find(target: Target): Promise<{
    rect: { x: number; y: number; width: number; height: number };
    viewport: Viewport;
  }> {
    const found = await this.device.evaluate<{
      found: boolean;
      count: number;
      rect?: { x: number; y: number; width: number; height: number };
      viewport: Viewport;
    }>(call(FIND, target));
    if (!found.found || !found.rect)
      throw new Error(`not on the page: ${describeTarget(target)}`);
    return { rect: found.rect, viewport: found.viewport };
  }

  async exists(target: Target): Promise<boolean> {
    const found = await this.device.evaluate<{ found: boolean }>(
      call(FIND, target),
    );
    return found.found;
  }

  /** The visual-viewport point `(fx, fy)` of the way across a target. */
  async pointIn(target: Target, fx = 0.5, fy = 0.5): Promise<Point> {
    const { rect, viewport } = await this.find(target);
    return toVisual(
      { x: rect.x + rect.width * fx, y: rect.y + rect.height * fy },
      viewport,
    );
  }

  async tap(target: Target | Point): Promise<void> {
    const at = isPoint(target) ? target : await this.pointIn(target);
    this.log("tap", {
      target: isPoint(target) ? null : describeTarget(target),
      at: rounded(at),
    });
    await this.device.tap(at);
  }

  /** A drag from a target (or point) by `dy` (and `dx`) CSS px. */
  async swipe(
    from: Target | Point,
    by: { dx?: number; dy: number },
    ms = 400,
    intent: SwipeIntent = "drag",
  ): Promise<void> {
    const start = isPoint(from) ? from : await this.pointIn(from);
    const end = { x: start.x + (by.dx ?? 0), y: start.y + by.dy };
    this.log("swipe", {
      from: isPoint(from) ? null : describeTarget(from),
      start: rounded(start),
      end: rounded(end),
      ms,
      intent,
    });
    await this.device.swipe(start, end, ms, intent);
  }

  async type(text: string): Promise<void> {
    this.log("type", { text });
    await this.device.type(text);
  }

  async hideKeyboard(): Promise<void> {
    this.log("hide keyboard");
    await this.device.hideKeyboard();
  }

  async rotate(orientation: "portrait" | "landscape"): Promise<void> {
    this.log("rotate", { orientation });
    await this.device.rotate(orientation);
  }

  async navigate(url: string): Promise<void> {
    this.log("navigate", { url });
    await this.device.navigate(url);
  }

  /** Records the page now: a screenshot, the probe and the checks. */
  async step(name: string, options: StepOptions = {}): Promise<Step> {
    const index = this.steps.length + 1;
    const step: Step = {
      index,
      name,
      t: Date.now() - this.started,
      screenshot: null,
      keyboard: null,
      actions: this.actions,
      checks: [],
      probe: null,
    };
    this.actions = [];
    this.steps.push(step);
    try {
      const png =
        this.screenshots && !options.noScreenshot
          ? await this.device.screenshot()
          : null;
      if (png)
        step.screenshot = saveImage(
          png,
          path.join(
            this.dir,
            `${String(index).padStart(2, "0")}-${slug(name)}`,
          ),
        );
      step.memory = await pageProcessMemory(this.device.engine);
      step.keyboard = await this.device.keyboardShown();
      const probe = await this.device.evaluate<Probe | null>(PROBE);
      if (!probe || typeof probe.innerHeight !== "number")
        throw new Error(
          `the page didn't answer the probe: ${JSON.stringify(probe)?.slice(0, 200)}`,
        );
      step.probe = probe;
      const ctx: StepContext = {
        labId: this.labId,
        settled: options.settled ?? false,
        pageScrolls: options.pageScrolls ?? false,
      };
      step.checks = [
        ...stepChecks(probe, ctx),
        ...traceChecks(probe.frames),
        ...(options.expect?.(probe) ?? []),
        ...(png && options.statusBar && this.device.engine === "ios"
          ? await this.statusBar(png)
          : []),
        ...(png ? await this.screenShowsPage() : []),
      ];
      if (!probe.installed) await this.install();
    } catch (error) {
      step.error = error instanceof Error ? error.message : String(error);
    }
    return step;
  }

  /**
   * Safari 26 takes its status bar's color from the page: from a fixed or
   * sticky element at the screen's edge, else the body's. `theme-color` no
   * longer counts, so nothing in the page's own numbers shows a wrong one.
   */
  private async statusBar(png: Buffer): Promise<Check[]> {
    const paper = await this.device.evaluate<string>(
      "getComputedStyle(document.body).backgroundColor",
    );
    const want = (paper.match(/\d+/g) ?? []).slice(0, 3).map(Number);
    const got = cornerColor(png);
    if (!got || want.length < 3) return [];
    return [
      expectation(
        "status-bar-on-paper",
        got.every((v, i) => Math.abs(v - (want[i] ?? 0)) <= 12),
        `the status bar is rgb(${got.join(", ")}), the page ${paper}`,
      ),
    ];
  }

  /** The step's picture is of the page, not something the phone put over it. */
  private async screenShowsPage(): Promise<Check[]> {
    if (!this.device.screenCovered) return [];
    const cover = await this.device.screenCovered().catch(() => null);
    return [
      expectation(
        "screen-shows-the-page",
        cover === null,
        cover ? `the screen shows ${cover}` : "it does",
        "warn",
      ),
    ];
  }

  /** Several steps right after an action, to catch motion mid-way. */
  async burst(name: string, delays: number[]): Promise<void> {
    let waited = 0;
    for (const delay of delays) {
      await this.wait(Math.max(0, delay - waited));
      waited = delay;
      await this.step(`${name} (+${delay} ms)`);
    }
  }

  /** A step for a scenario that threw, with whatever the screen shows. */
  async failure(error: unknown): Promise<void> {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`  ${new Date().toISOString()} scenario failed: ${message}`);
    const step = await this.step("error");
    step.error = message;
    // The page's process died (Playwright: "Target crashed"; a page that
    // reloaded by itself shows as no-reload instead). Always a failure: the
    // person would have lost the page.
    if (/target crashed|page crashed|renderer.*(crash|gone)/i.test(message))
      step.checks.push({
        id: "page-process-alive",
        ok: false,
        severity: "fail",
        detail: `the page's process crashed after: ${
          this.steps
            .flatMap((s) => s.actions)
            .slice(-3)
            .map((a) => `${a.type} ${JSON.stringify(a.detail)}`)
            .join("; ") || "nothing"
        }${step.memory ? `; page processes ${step.memory.rssMb} MB` : ""}`,
      });
  }
}

/** A check a scenario adds to a step. */
export function expectation(
  id: string,
  ok: boolean,
  detail: string,
  severity: Check["severity"] = "fail",
): Check {
  return { id, ok, severity, detail };
}

function isPoint(t: Target | Point): t is Point {
  return "x" in t && "y" in t;
}

function describeTarget(t: Target): string {
  return t.text === undefined ? t.selector : `${t.selector} "${t.text}"`;
}

function rounded(p: Point): Point {
  return { x: Math.round(p.x), y: Math.round(p.y) };
}

export function slug(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
}
