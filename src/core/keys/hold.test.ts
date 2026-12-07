import { describe, expect, it } from "vitest";
import {
  KEY_HOLD_IDLE,
  KEY_HOLD_MS,
  type KeyHold,
  type KeyHoldEvent,
  keyHoldReducer,
  keyHoldWait,
  showsKeys,
} from "./hold";

const DOWN: KeyHoldEvent = { type: "mod-down", alone: true, typing: false };

/** Plays events in order: `[event, now]`. */
function play(steps: readonly (readonly [KeyHoldEvent, number])[]): KeyHold {
  return steps.reduce<KeyHold>(
    (state, [event, now]) => keyHoldReducer(state, event, now),
    KEY_HOLD_IDLE,
  );
}

describe("keyHoldReducer", () => {
  it("shows the keys once the modifier has been held alone long enough", () => {
    const held = play([[DOWN, 1000]]);
    expect(held).toEqual({ kind: "holding", since: 1000 });
    expect(showsKeys(keyHoldReducer(held, { type: "tick" }, 1499))).toBe(false);
    expect(
      showsKeys(keyHoldReducer(held, { type: "tick" }, 1000 + KEY_HOLD_MS)),
    ).toBe(true);
  });

  it("keeps counting from the first press through a key's repeats", () => {
    const state = play([
      [DOWN, 0],
      [DOWN, 300],
      [{ type: "tick" }, KEY_HOLD_MS],
    ]);
    expect(showsKeys(state)).toBe(true);
  });

  it.each<[string, KeyHoldEvent]>([
    ["letting go", { type: "mod-up" }],
    ["another key", { type: "other" }],
    ["the window losing focus", { type: "let-go" }],
  ])("takes the keys away at once on %s", (_, event) => {
    const showing = play([
      [DOWN, 0],
      [{ type: "tick" }, KEY_HOLD_MS],
    ]);
    expect(keyHoldReducer(showing, event, KEY_HOLD_MS + 1)).toBe(KEY_HOLD_IDLE);
  });

  it("never shows them when another key ends the hold first", () => {
    const state = play([
      [DOWN, 0],
      [{ type: "other" }, 100],
      [{ type: "tick" }, KEY_HOLD_MS],
    ]);
    expect(state).toBe(KEY_HOLD_IDLE);
  });

  it("doesn't start with another key or modifier down, or in a text field", () => {
    expect(play([[{ type: "mod-down", alone: false, typing: false }, 0]])).toBe(
      KEY_HOLD_IDLE,
    );
    expect(play([[{ type: "mod-down", alone: true, typing: true }, 0]])).toBe(
      KEY_HOLD_IDLE,
    );
  });

  it("returns the same state when nothing changes", () => {
    expect(keyHoldReducer(KEY_HOLD_IDLE, { type: "mod-up" }, 0)).toBe(
      KEY_HOLD_IDLE,
    );
    const held = play([[DOWN, 0]]);
    expect(keyHoldReducer(held, DOWN, 10)).toBe(held);
    expect(keyHoldReducer(held, { type: "tick" }, 10)).toBe(held);
  });
});

describe("keyHoldWait", () => {
  it("is the time left in a hold, and null otherwise", () => {
    expect(keyHoldWait(KEY_HOLD_IDLE, 0)).toBeNull();
    expect(keyHoldWait({ kind: "holding", since: 100 }, 300)).toBe(
      KEY_HOLD_MS - 200,
    );
    expect(keyHoldWait({ kind: "holding", since: 0 }, KEY_HOLD_MS * 2)).toBe(0);
    expect(keyHoldWait({ kind: "showing" }, 0)).toBeNull();
  });
});
