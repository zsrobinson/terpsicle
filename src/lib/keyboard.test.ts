import { describe, expect, it } from "vitest";
import {
  hidesTabBar,
  KEYBOARD_AT_REST,
  type KeyboardState,
  keyboardCovers,
  nextKeyboard,
} from "./keyboard";

const run = (...events: Parameters<typeof nextKeyboard>[1][]): KeyboardState =>
  events.reduce(nextKeyboard, KEYBOARD_AT_REST);

describe("keyboardCovers", () => {
  it("is up when the visual viewport is much shorter than the layout", () => {
    // Real readings (docs/MOBILE-TESTING.md): iOS 26 at 714 over 404,
    // Android 17's Chrome at 782 over 470.
    expect(keyboardCovers({ layoutHeight: 714, height: 404, scale: 1 })).toBe(
      true,
    );
    expect(keyboardCovers({ layoutHeight: 782, height: 470, scale: 1 })).toBe(
      true,
    );
  });

  it("is down at rest, and for a browser's toolbar coming and going", () => {
    expect(keyboardCovers({ layoutHeight: 714, height: 714, scale: 1 })).toBe(
      false,
    );
    expect(keyboardCovers({ layoutHeight: 754, height: 714, scale: 1 })).toBe(
      false,
    );
  });

  it("isn't fooled by a pinch zoom", () => {
    expect(keyboardCovers({ layoutHeight: 714, height: 357, scale: 2 })).toBe(
      false,
    );
    expect(keyboardCovers({ layoutHeight: 714, height: 202, scale: 2 })).toBe(
      true,
    );
  });
});

describe("nextKeyboard", () => {
  it("hides the tab bar from the tap on a field until its keyboard has gone", () => {
    const tapped = run({ type: "focus", text: true });
    expect(hidesTabBar(tapped)).toBe(true);
    const up = nextKeyboard(tapped, { type: "measure", up: true });
    expect(hidesTabBar(up)).toBe(true);
    expect(up.up).toBe(true);
  });

  it("brings the tab bar back when the keyboard goes and the field keeps focus (Android's Back)", () => {
    const away = run(
      { type: "focus", text: true },
      { type: "measure", up: true },
      { type: "measure", up: false },
    );
    expect(hidesTabBar(away)).toBe(false);
  });

  it("brings it back when the field lets go (iOS's ✓, a tap elsewhere)", () => {
    const done = run(
      { type: "focus", text: true },
      { type: "measure", up: true },
      { type: "focus", text: false },
    );
    // The keyboard is still on its way down: still out of the way.
    expect(hidesTabBar(done)).toBe(true);
    expect(
      hidesTabBar(nextKeyboard(done, { type: "measure", up: false })),
    ).toBe(false);
    expect(
      hidesTabBar(
        run({ type: "focus", text: true }, { type: "focus", text: false }),
      ),
    ).toBe(false);
  });

  it("stays out of the way while a keyboard that's coming is measured late", () => {
    const tapped = run(
      { type: "focus", text: true },
      { type: "measure", up: false },
    );
    expect(hidesTabBar(tapped)).toBe(true);
  });

  it("comes back when a focused field brings no keyboard (a hardware one, a script's focus)", () => {
    const none = run({ type: "focus", text: true }, { type: "waited" });
    expect(hidesTabBar(none)).toBe(false);
  });

  it("steps aside again when the same field's keyboard comes back", () => {
    const again = run(
      { type: "focus", text: true },
      { type: "measure", up: true },
      { type: "measure", up: false },
      { type: "measure", up: true },
    );
    expect(hidesTabBar(again)).toBe(true);
  });

  it("a wait that ends after the keyboard came changes nothing", () => {
    const up = run(
      { type: "focus", text: true },
      { type: "measure", up: true },
      { type: "waited" },
    );
    expect(hidesTabBar(up)).toBe(true);
  });
});
