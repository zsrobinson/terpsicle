// What the scenarios share: their shape, the workbench drawer's parts and
// the checks more than one of them makes.

import type { Check, Probe } from "./checks";
import type { Engine } from "./device";
import { expectation, type Lab, type Target } from "./lab";

export interface Scenario {
  id: string;
  title: string;
  /** The page it starts on, on the deployment under test. */
  path?: string;
  /** Why this scenario means nothing on an engine, if it doesn't. */
  skip?: (engine: Engine) => string | null;
  run(lab: Lab): Promise<void>;
}

export const DRAWER = "[data-workbench-drawer]";
/** At rest the whole row is the handle; raised, the grabber is. */
export const GRABBER: Target = {
  selector: `${DRAWER} button[aria-label$="the panel"]`,
};
/** A tool in the drawer's strip, which shows from half up. */
export const STRIP = `${DRAWER} [data-tool-strip]`;
export const tool = (label: string): Target => ({
  selector: `${STRIP} button`,
  text: label,
});
/** A snap slides for the drawer's `--dur-sheet` (450ms). */
export const SETTLE = 800;

export type Snap = "peek" | "half" | "full";

export async function snapOf(lab: Lab): Promise<Snap | null> {
  return lab.device.evaluate<Snap | null>(
    `document.querySelector('${DRAWER}')?.getAttribute('data-snap') ?? null`,
  );
}

/**
 * Drops the frames so far: the lab's own up and down, which
 * `drawer-moves-one-way` shouldn't read as the drawer's.
 */
export async function dropFrames(lab: Lab): Promise<void> {
  await lab.device.evaluate("(window.__lab?.frames.splice(0), true)");
}

/** Taps the grabber (peek → half → full → peek) until the drawer is at `snap`. */
export async function snapTo(lab: Lab, snap: Snap): Promise<void> {
  let taps = 0;
  for (; taps < 3 && (await snapOf(lab)) !== snap; taps++) {
    await lab.tap(GRABBER);
    await lab.wait(SETTLE);
  }
  // Half to peek goes by way of full.
  if (taps > 1) await dropFrames(lab);
}

/** The keyboard is up (real engines only; others can't tell). */
export function keyboardUp(lab: Lab, up: boolean): (p: Probe) => Check[] {
  return () => {
    const last = lab.steps.at(-1);
    const shown = last?.keyboard ?? null;
    if (shown === null) return [];
    return [
      expectation(
        up ? "keyboard-up" : "keyboard-down",
        shown === up,
        `keyboard ${shown ? "up" : "down"}`,
        "warn",
      ),
    ];
  };
}

/**
 * The tab bar steps aside for the keyboard: where one came up, since it's
 * the keyboard that moves it (~/lib/keyboard), not the field's focus. An
 * engine with no keyboard (or one that can't tell) keeps its bar.
 */
export function tabBarStepsAside(lab: Lab, what: string) {
  return (p: Probe): Check[] =>
    lab.steps.at(-1)?.keyboard === true
      ? [
          expectation(
            "tab-bar-steps-aside",
            p.tabBar?.hidden !== false,
            `tab bar ${p.tabBar?.hidden ? "hidden" : "showing"} ${what}`,
          ),
        ]
      : [];
}

/**
 * The phone's own Back, from a page it should leave. A press that leaves
 * the address where it was is a broken Back (on Android, something
 * invisible took it), and the rest can't be seen: the step says so, with
 * where the key went in its actions, and Back is pressed again.
 */
export async function phoneBack(lab: Lab): Promise<void> {
  const from = await lab.device.evaluate<string>("location.href");
  await lab.back();
  const moved = await lab.device.evaluate<boolean>(
    `new Promise((done) => { const t0 = performance.now(); (function check() { if (location.href !== ${JSON.stringify(from)}) return done(true); if (performance.now() - t0 > 3000) return done(false); setTimeout(check, 100); })(); })`,
  );
  if (moved) return;
  await lab.step("Back left the page where it was", {
    expect: () => [
      expectation(
        "back-lands",
        false,
        "the address hadn't changed 3 s after the phone's Back; pressed it again",
      ),
    ],
  });
  await lab.back();
}

/**
 * Safari's own Back gesture: a swipe in from the screen's left edge at `y`,
 * `dy` its drift. Safari hands some of the lab's swipes to the page instead
 * (the lab's touch, not the app), and then there's no Back: up to four
 * tries, each while the address is still where it was. Whether it left.
 */
export async function edgeSwipeBack(
  lab: Lab,
  y: number,
  dy = 0,
): Promise<boolean> {
  const from = await lab.device.evaluate<string>("location.href");
  const left = async () => {
    for (let waited = 0; waited < 1000; waited += 100) {
      if ((await lab.device.evaluate<string>("location.href")) !== from)
        return true;
      await lab.wait(100);
    }
    return false;
  };
  for (let tries = 0; tries < 4; tries++) {
    await lab.swipe({ x: 1, y }, { dx: 280, dy }, 350, "edge");
    if (await left()) return true;
  }
  return false;
}

/** Taps a field and waits out the keyboard: a slow phone can take seconds. */
export async function tapField(lab: Lab, field: Target): Promise<void> {
  await lab.tap(field);
  for (let i = 0; i < 20 && (await lab.device.keyboardShown()) === false; i++)
    await lab.wait(250);
  await lab.wait(SETTLE);
}

/** Below full, a workbench has its tab bar, unless a finger is typing. */
export function tabBarShows(p: Probe): Check[] {
  return [
    expectation(
      "tab-bar-shows",
      p.tabBar?.hidden === false,
      p.tabBar?.hidden
        ? `no tab bar with the drawer at ${p.drawer?.snap}`
        : "it shows",
    ),
  ];
}

export function snapIs(snaps: Snap[]) {
  return (p: Probe): Check[] => [
    expectation(
      "drawer-snap",
      snaps.includes(p.drawer?.snap as Snap),
      `at ${p.drawer?.snap}, expected ${snaps.join(" or ")}`,
      "warn",
    ),
  ];
}
