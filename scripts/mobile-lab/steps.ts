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

/** Taps the grabber (peek → half → full → peek) until the drawer is at `snap`. */
export async function snapTo(lab: Lab, snap: Snap): Promise<void> {
  let taps = 0;
  for (; taps < 3 && (await snapOf(lab)) !== snap; taps++) {
    await lab.tap(GRABBER);
    await lab.wait(SETTLE);
  }
  // Half to peek goes by way of full: the lab's own up and down, which
  // `drawer-moves-one-way` shouldn't read as the drawer's.
  if (taps > 1)
    await lab.device.evaluate("(window.__lab?.frames.splice(0), true)");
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
