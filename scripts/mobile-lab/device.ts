// What a scenario can do to a phone. Each engine implements it: Playwright
// (WebKit or Chromium with a phone's viewport and touch), Chrome on an
// Android emulator over adb, and Safari in the iOS Simulator over Appium.

import { FORGET } from "./page-scripts";

export type Engine = "webkit" | "chromium" | "android" | "ios";

/**
 * How a swipe is meant: a "drag" moves what's under the finger, a "scroll"
 * scrolls it, and an "edge" swipe comes in from the screen's edge (Safari's
 * Back), moving from the instant it lands, as a thumb does.
 */
export type SwipeIntent = "drag" | "scroll" | "edge";

export interface Point {
  x: number;
  y: number;
}

/** The visual viewport, in the layout viewport's CSS pixels. */
export interface Viewport {
  offsetTop: number;
  offsetLeft: number;
  scale: number;
}

export interface Device {
  readonly engine: Engine;
  /** A human name for the report: model, OS and browser versions. */
  describe(): Promise<string>;
  /**
   * Whether touches, the keyboard and the browser's toolbars are the real
   * ones (adb, XCUITest) rather than synthesized events.
   */
  readonly real: boolean;
  /** Starts a scenario (a fresh recording) and loads `url`. */
  begin(url: string, video: string | null): Promise<void>;
  /** Ends the scenario; returns the recording's path if one was made. */
  end(): Promise<string | null>;
  /** Evaluates a JavaScript expression in the page; JSON in and out. */
  evaluate<T>(expression: string): Promise<T>;
  /** Reloads nothing: navigates the current tab to `url`. */
  navigate(url: string): Promise<void>;
  /** The phone's own Back: Safari's button, Android's Back, else history. */
  back(): Promise<void>;
  /** A tap at a point in the visual viewport, in CSS pixels. */
  tap(at: Point): Promise<void>;
  /**
   * One finger from `from` to `to` over `ms`, in visual-viewport CSS px.
   * Where there's no real finger, a "scroll" is sent as a wheel and the rest
   * as a pointer drag; on ios an "edge" swipe has no press before it moves.
   */
  swipe(from: Point, to: Point, ms: number, intent: SwipeIntent): Promise<void>;
  /** Types into whatever has focus, through the keyboard. */
  type(text: string): Promise<void>;
  /** Whether the on-screen keyboard is up (null: can't tell). */
  keyboardShown(): Promise<boolean | null>;
  /** Puts the keyboard away the way a person would, if it's up. */
  hideKeyboard(): Promise<void>;
  rotate(orientation: "portrait" | "landscape"): Promise<void>;
  /** The whole screen: browser chrome, keyboard and all where possible. */
  screenshot(): Promise<Buffer>;
  close(): Promise<void>;
  /**
   * What the host saw of a crashed page process since the last call (kernel
   * lines: a segfault, an OOM kill), if the engine runs on this machine.
   */
  crashEvidence?(): Promise<string | null>;
  /**
   * What the phone shows over the page instead of it, if anything (null:
   * the page): the browser's launch screen, say, which leaves every picture
   * a picture of that while taps still reach the page.
   */
  screenCovered?(): Promise<string | null>;
  /**
   * Where a key such as Back goes now, for the report: the focused window
   * and whether the keyboard is up.
   */
  whereKeysGo?(): Promise<Record<string, unknown>>;
}

/**
 * Clears what the last scenario left in a browser that every scenario shares
 * (the real phones; Playwright gives each its own), from a page of the site
 * with no app on it. The move also stops the browser from reading the next
 * scenario's page as a reload of the last one's and restoring its scroll.
 */
export async function forget(device: Device, url: string): Promise<void> {
  await device.navigate(new URL("/robots.txt", url).href);
  for (let i = 0; i < 40; i++) {
    const state = await device.evaluate<string>(FORGET);
    if (state.startsWith("done")) {
      if (state !== "done") console.log(`  clearing storage: ${state}`);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("couldn't clear the last scenario's storage");
}

/** How much the page grows or shrinks by when a browser's toolbar moves. */
const TOOLBAR_MOVED = 30;

/**
 * Whether a mapping measured on a page this tall still holds. A toolbar
 * sliding away moves the page's origin on the screen, and shows as a change
 * in `innerHeight`. (A keyboard changes it by the home indicator at most.)
 */
export function mappingHolds(measured: number, now: number): boolean {
  return Math.abs(measured - now) < TOOLBAR_MOVED;
}

/**
 * Where a page's layout coordinates land on a real screen. `origin` is the
 * screen position of the visual viewport's top-left corner and `unit` the
 * screen units per CSS pixel (device pixels on Android, points on iOS).
 */
export interface ScreenMapping {
  origin: Point;
  unit: number;
}

/** A layout-viewport point (getBoundingClientRect) → visual-viewport CSS px. */
export function toVisual(at: Point, viewport: Viewport): Point {
  return {
    x: (at.x - viewport.offsetLeft) * viewport.scale,
    y: (at.y - viewport.offsetTop) * viewport.scale,
  };
}

/** A visual-viewport point in CSS px → screen units. */
export function toScreen(at: Point, mapping: ScreenMapping): Point {
  return {
    x: Math.round(mapping.origin.x + at.x * mapping.unit),
    y: Math.round(mapping.origin.y + at.y * mapping.unit),
  };
}

/**
 * The mapping from one calibration tap: the screen point we touched, and
 * where the page saw the touch (layout coordinates, with the visual viewport
 * at that moment).
 */
export function calibrate(
  screen: Point,
  seen: Point & Viewport,
  unit: number,
): ScreenMapping {
  const visual = toVisual(seen, seen);
  return {
    origin: { x: screen.x - visual.x * unit, y: screen.y - visual.y * unit },
    unit,
  };
}
