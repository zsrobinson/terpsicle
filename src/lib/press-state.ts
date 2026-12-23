import { isTextEntry } from "./keyboard";

// A finger's press shows on the first frame it touches. Browsers hold `:active`
// back from a touch: Chrome on Android waits to see whether the finger scrolls,
// and iOS Safari sets it only on a page that listens for touches. So a touch or
// pen press marks what it's on, and everything around that, with
// `data-touch-press`, and the press styles (styles.css) read either. A finger
// that starts to scroll is a cancelled press (`pointercancel`). A mouse's
// `:active` is already immediate.

// Not `data-pressed`: Base UI sets that on a pressed toggle and an open
// menu's trigger.
const PRESSED = "data-touch-press";

let marked: Element[] = [];

function clear(): void {
  for (const element of marked) element.removeAttribute(PRESSED);
  marked = [];
}

/** Marks `target` and its ancestors pressed, as `:active` would be. */
export function markPressed(target: EventTarget | null): void {
  clear();
  let element = target instanceof Element ? target : null;
  while (element && element !== document.documentElement) {
    element.setAttribute(PRESSED, "");
    marked.push(element);
    element = element.parentElement;
  }
}

/** Ends the press `markPressed` began. */
export const endPress = clear;

function onPointerDown(event: PointerEvent): void {
  if (event.pointerType === "mouse" || !event.isPrimary) return;
  markPressed(event.target);
}

// Text doesn't select under a finger that's moving a drawer or a sheet (Base UI
// marks one `data-swiping` from the finger's touch-down). Not `select-none`
// while it swipes: `user-select` is inherited, so each touch-down would restyle
// everything inside. A field's text is left alone, so a long press in the
// drawer's Search or a tap to place the caret still works.
function onSelectStart(event: Event): void {
  const { target } = event;
  const element =
    target instanceof Element
      ? target
      : target instanceof Node
        ? target.parentElement
        : null;
  if (isTextEntry(element)) return;
  if (element?.closest("[data-swiping]")) event.preventDefault();
}

let installed = false;

/** Listens for presses, once (the root layout's first effect). */
export function installPressState(): void {
  if (installed) return;
  installed = true;
  const options = { capture: true, passive: true } as const;
  window.addEventListener("pointerdown", onPointerDown, options);
  for (const type of ["pointerup", "pointercancel"] as const)
    window.addEventListener(type, endPress, options);
  // The page hidden mid-press (a tab that opened another site) never sees
  // the finger lift.
  window.addEventListener("pagehide", endPress, options);
  window.addEventListener("selectstart", onSelectStart, { capture: true });
  // iOS Safari applies `:active` only on a page that listens for touches.
  window.addEventListener("touchstart", () => {}, options);
}
