import { type RefObject, useEffect } from "react";

// A press outside an open popover, menu or select only closes it
// (docs/RULES.md). Base UI closes a non-modal popup on a press outside and lets
// the press through, to whatever is under it. A modal popup would stop it, but
// it locks the page's scroll, hides the page from assistive tech and keeps
// blocking presses while it fades out, so the kit's popups stay non-modal and
// this stops the dismissing press itself.
//
// While a kit popup is open, a primary press that starts outside every open
// popup, every floating layer, a dialog opened over it and the popup's own
// toggle is a dismissing press:
// each of its events (pointer, mouse, touch and the click) stops at its target,
// so nothing on the page under it acts. Base UI's own listeners on that target
// still run, so the popup still closes, and the press can't move focus
// (`preventDefault` on its mousedown), so focus goes back to the popup's
// trigger. Hover is untouched, and the next press acts as usual.

type Entry = {
  popup: RefObject<HTMLElement | null>;
  /** What toggles the popup when it isn't a Base UI trigger (an anchor). */
  toggle?: () => Element | null | undefined;
};

const entries = new Set<Entry>();

/** A floating layer of any kind, or a Base UI trigger whose popup is open. */
const EXEMPT =
  '[data-floating], [data-popup-open][aria-haspopup][aria-expanded="true"]';

/** The kit's dialog and what's around it (./dialog). */
const DIALOG = '[data-slot="dialog-content"], [data-slot="dialog-overlay"]';

/**
 * Whether `dialog` opened over `popup` (the screenshot's editor, from the
 * feedback popover), so it's in front of it. Each is drawn after what was
 * open before it; a popup opened from inside a dialog comes after that dialog.
 */
function isOver(dialog: Element, popup: Element): boolean {
  return Boolean(
    popup.compareDocumentPosition(dialog) & Node.DOCUMENT_POSITION_FOLLOWING,
  );
}

/** Whether a press on `target` only dismisses an open kit popup. */
export function isDismissingPress(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  const dialog = target.closest(DIALOG);
  let open = false;
  for (const { popup, toggle } of entries) {
    const element = popup.current;
    // Base UI drops `data-open` as a popup starts to close: a press while
    // it fades out goes through.
    if (!element?.isConnected || !element.hasAttribute("data-open")) continue;
    if (element.contains(target)) return false;
    if (toggle?.()?.contains(target)) return false;
    if (dialog && isOver(dialog, element)) continue;
    open = true;
  }
  return open && !target.closest(EXEMPT);
}

/** The events of one press after its pointerdown, the click last. */
const PRESS = [
  "touchstart",
  "mousedown",
  "pointerup",
  "touchend",
  "mouseup",
  "click",
] as const;

let pressing = false;

/**
 * Stops `event` at its target, after the listeners there (Base UI's, which
 * closes the popup) but before any ancestor's (React's, at the root).
 * Registered from the window's capture phase, so it comes ahead of Base
 * UI's own, added from the document's: `stopPropagation` lets those run.
 */
function stopAtTarget(event: Event): void {
  const target = event.target;
  if (!target) return;
  target.addEventListener(
    event.type,
    (e) => {
      e.stopPropagation();
      // No focus moving to what's under the press, no link followed, no
      // label pressing its control.
      if (e.type === "mousedown" || e.type === "click") e.preventDefault();
    },
    { once: true },
  );
}

function onPointerDown(event: PointerEvent): void {
  pressing =
    event.isPrimary && event.button === 0 && isDismissingPress(event.target);
  if (pressing) stopAtTarget(event);
}

function onPress(event: Event): void {
  if (!pressing) return;
  stopAtTarget(event);
  if (event.type === "click") pressing = false;
}

function endPress(): void {
  pressing = false;
}

let installed = false;

function install(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const capture = { capture: true } as const;
  window.addEventListener("pointerdown", onPointerDown, capture);
  for (const type of PRESS) window.addEventListener(type, onPress, capture);
  // A scroll by finger or a key's click ends it without a click of its own.
  window.addEventListener("pointercancel", endPress, capture);
  window.addEventListener("keydown", endPress, capture);
}

/**
 * Makes a press outside `popup`, while it's open, only close it. `toggle`
 * is the caller's own button that opens and closes it, when that isn't a
 * Base UI trigger (a popover's `virtualRef` anchor): a press on it toggles.
 */
export function useDismissOnly(
  popup: RefObject<HTMLElement | null>,
  toggle?: () => Element | null | undefined,
): void {
  useEffect(() => {
    install();
    const entry: Entry = { popup, toggle };
    entries.add(entry);
    return () => {
      entries.delete(entry);
    };
  }, [popup, toggle]);
}
