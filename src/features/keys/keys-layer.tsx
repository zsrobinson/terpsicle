import { useEffect, useRef, useState } from "react";
import {
  KEY_HOLD_IDLE,
  type KeyHold,
  type KeyHoldEvent,
  keyHoldReducer,
  keyHoldWait,
  showsKeys,
} from "~/core/keys/hold";
import { lazyComponent } from "~/lib/lazy-component";
import { isApple, isTypingTarget, useShortcut } from "~/lib/shortcuts";

// Hold ⌘ to see the keys, `?` for all of them (docs/decisions.md, "Hold ⌘
// to see the keys"). On every page but `/`: this part only listens, and the
// badges and the list load the first time they're wanted, so no page's
// first load carries them.

const KeyBadges = lazyComponent<object>(
  () => import("./key-badges").then((m) => m.KeyBadges),
  () => null,
  { Loading: null },
);

const ShortcutsDialog = lazyComponent<{ onClose: () => void }>(
  () => import("./shortcuts-dialog").then((m) => m.ShortcutsDialog),
  () => null,
  { Loading: null },
);

/** ⌘ on Apple, Ctrl elsewhere, as `KeyboardEvent.key` names it. */
const MOD = isApple ? "Meta" : "Control";

export function KeysLayer() {
  const showing = useKeyHold();
  const [listOpen, setListOpen] = useState(false);
  useShortcut({ key: "?", overDialogs: true }, (event) => {
    // Held down, it's still one press.
    if (!event.repeat) setListOpen((open) => !open);
    return true;
  });
  return (
    <>
      {showing && !listOpen ? <KeyBadges /> : null}
      {listOpen ? <ShortcutsDialog onClose={() => setListOpen(false)} /> : null}
    </>
  );
}

/** Whether ⌘ (Ctrl) has been held alone long enough to show the keys. */
function useKeyHold(): boolean {
  const [hold, setHold] = useState<KeyHold>(KEY_HOLD_IDLE);
  const current = useRef(hold);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Keys down now, other than the modifiers. A Mac sends no keyup for a
    // key pressed while ⌘ is down, so letting go of ⌘ forgets them all.
    const down = new Set<string>();

    const send = (event: KeyHoldEvent) => {
      const now = performance.now();
      const next = keyHoldReducer(current.current, event, now);
      if (next !== current.current) {
        current.current = next;
        setHold(next);
        // Its code is on its way while the modifier is held.
        if (next.kind === "holding") void KeyBadges.preload();
      }
      // A timer can fire a moment early by the page's clock: a tick that
      // came too soon asks again for what's left.
      clearTimeout(timer);
      const wait = keyHoldWait(next, now);
      if (wait !== null)
        timer = setTimeout(() => send({ type: "tick" }), Math.max(wait, 1));
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== MOD) {
        if (!["Meta", "Control", "Shift", "Alt"].includes(event.key))
          down.add(event.code);
        send({ type: "other" });
        return;
      }
      if (event.repeat) return;
      send({
        type: "mod-down",
        alone:
          down.size === 0 &&
          !event.shiftKey &&
          !event.altKey &&
          !(isApple ? event.ctrlKey : event.metaKey),
        typing: event.isComposing || isTypingTarget(event.target),
      });
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === MOD) {
        down.clear();
        send({ type: "mod-up" });
      } else down.delete(event.code);
    };
    // A ⌘-click (a link in a new tab) is a press, not a hold.
    const onPointerDown = () => send({ type: "other" });
    const letGo = () => {
      down.clear();
      send({ type: "let-go" });
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") letGo();
    };

    // Capture: a handler that stops a key still lets go of the keys.
    const capture = { capture: true } as const;
    window.addEventListener("keydown", onKeyDown, capture);
    window.addEventListener("keyup", onKeyUp, capture);
    window.addEventListener("pointerdown", onPointerDown, capture);
    window.addEventListener("blur", letGo);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", onKeyDown, capture);
      window.removeEventListener("keyup", onKeyUp, capture);
      window.removeEventListener("pointerdown", onPointerDown, capture);
      window.removeEventListener("blur", letGo);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return showsKeys(hold);
}
