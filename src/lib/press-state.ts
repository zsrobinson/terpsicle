import { isTextEntry } from "./keyboard";

// A finger's press shows on the first frame it touches. Browsers hold `:active`
// back from a touch: Chrome on Android waits to see whether the finger scrolls,
// and iOS Safari sets it only on a page that listens for touches. So a touch or
// pen press marks what it's on, and everything around that, with
// `data-touch-press`, and the press styles (styles.css) read either. A finger
// that starts to scroll is a cancelled press (`pointercancel`), and so is one
// that has moved: a drawer dragged by a script never sends `pointercancel`. A
// mouse's `:active` is already immediate.

// Not `data-pressed`: Base UI sets that on a pressed toggle and an open
// menu's trigger.
const PRESSED = "data-touch-press";

/** How far a finger moves, in px, before it's dragging and not pressing. */
const DRAG_SLOP = 8;

let marked: Element[] = [];
let from = { x: 0, y: 0 };

function clear(): void {
  for (const element of marked) element.removeAttribute(PRESSED);
  marked = [];
}

/**
 * Marks `target` and its ancestors pressed, as `:active` would be. A row
 * touched on the control that covers it is marked "row", so it can fill for
 * that and not for its ⋯.
 */
export function markPressed(target: EventTarget | null): void {
  clear();
  let element = target instanceof Element ? target : null;
  const row = element?.closest(".row-cover")?.closest("[data-glide-item]");
  while (element && element !== document.documentElement) {
    element.setAttribute(PRESSED, element === row ? "row" : "");
    marked.push(element);
    element = element.parentElement;
  }
}

/** Ends the press `markPressed` began. */
export const endPress = clear;

function onPointerDown(event: PointerEvent): void {
  if (event.pointerType === "mouse" || !event.isPrimary) return;
  from = { x: event.clientX, y: event.clientY };
  markPressed(event.target);
}

function onPointerMove(event: PointerEvent): void {
  if (marked.length === 0 || !event.isPrimary) return;
  const moved = Math.hypot(event.clientX - from.x, event.clientY - from.y);
  if (moved > DRAG_SLOP) clear();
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
  window.addEventListener("pointermove", onPointerMove, options);
  for (const type of ["pointerup", "pointercancel"] as const)
    window.addEventListener(type, endPress, options);
  // The page hidden mid-press (a tab that opened another site) never sees
  // the finger lift.
  window.addEventListener("pagehide", endPress, options);
  window.addEventListener("selectstart", onSelectStart, { capture: true });
  // iOS Safari applies `:active` only on a page that listens for touches.
  window.addEventListener("touchstart", () => {}, options);
}
