// Hold ⌘ (Ctrl off Apple) to see the keys (docs/decisions.md, "Hold ⌘ to see
// the keys"): held on its own for `KEY_HOLD_MS`, every control on screen with
// a shortcut shows its key. Letting go, any other key or press, the window
// losing focus or the page hiding takes them away at once, and a hold that
// starts in a text field never shows them. Time is an argument: the page
// passes `performance.now()`.

/** How long the modifier is held, alone, before the keys show. */
export const KEY_HOLD_MS = 500;

export type KeyHold =
  | { readonly kind: "idle" }
  /** The modifier went down alone at `since`. */
  | { readonly kind: "holding"; readonly since: number }
  | { readonly kind: "showing" };

export type KeyHoldEvent =
  /**
   * The modifier went down. `alone`: no other key or modifier with it;
   * `typing`: in a text field.
   */
  | {
      readonly type: "mod-down";
      readonly alone: boolean;
      readonly typing: boolean;
    }
  /** Any other key, or a press of the pointer. */
  | { readonly type: "other" }
  | { readonly type: "mod-up" }
  /** The window lost focus or the page hid: no key can end here. */
  | { readonly type: "let-go" }
  /** Time passed: the page's timer, `keyHoldWait` after a change. */
  | { readonly type: "tick" };

export const KEY_HOLD_IDLE: KeyHold = { kind: "idle" };

/** The next state; the same object when nothing changed. */
export function keyHoldReducer(
  state: KeyHold,
  event: KeyHoldEvent,
  now: number,
): KeyHold {
  switch (event.type) {
    case "mod-down":
      if (!event.alone || event.typing)
        return state.kind === "idle" ? state : KEY_HOLD_IDLE;
      // Still down (a key's repeat): the hold goes on from when it began.
      return state.kind === "idle" ? { kind: "holding", since: now } : state;
    case "tick":
      return state.kind === "holding" && now - state.since >= KEY_HOLD_MS
        ? { kind: "showing" }
        : state;
    case "other":
    case "mod-up":
    case "let-go":
      return state.kind === "idle" ? state : KEY_HOLD_IDLE;
  }
}

/** Milliseconds until a `tick` should come, or null when none is due. */
export function keyHoldWait(state: KeyHold, now: number): number | null {
  if (state.kind !== "holding") return null;
  return Math.max(0, state.since + KEY_HOLD_MS - now);
}

export function showsKeys(state: KeyHold): boolean {
  return state.kind === "showing";
}
