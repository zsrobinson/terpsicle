// Whether a phone's on-screen keyboard is up, one answer for the whole app:
// the workbench drawer raises for it, and the tab bar steps out of its way
// (~/hooks/use-keyboard). Phones shrink the visual viewport for the keyboard
// and leave the layout alone (interactive-widget's default,
// `resizes-visual`), so that's what says it, not focus: a field can keep
// focus after Android's Back has put its keyboard away. The layout is the
// root's `clientHeight`, not `innerHeight`: once Safari has scrolled the
// window for a field (a Chat room, pinned to what's visible), iOS 26 gives
// `innerHeight` as the visual viewport's 404 too, and the keyboard was never
// up there.
//
// Focus says only that a keyboard is coming. From a tap on a field to the
// viewport's first resize the tab bar is already out of the way, as it
// always was, and it comes back once the keyboard goes, focus or no.

/** What the visual viewport can't lose to a browser's toolbars alone. */
const KEYBOARD_MIN = 80;
/** How long a focused field may take to bring its keyboard. */
export const KEYBOARD_WAIT_MS = 1000;

/** One reading of the viewport. */
export interface ViewportReading {
  /** The layout viewport's height: the root element's `clientHeight`. */
  layoutHeight: number;
  /** The visual viewport's height and zoom. */
  height: number;
  scale: number;
}

/**
 * The keyboard covers part of the layout. Scaled back by the zoom, so a
 * pinch isn't a keyboard; the visual viewport's offset is left out, as
 * iOS 26 counts the page's own scroll in it and a pan isn't a keyboard
 * going away.
 */
export function keyboardCovers({
  layoutHeight,
  height,
  scale,
}: ViewportReading): boolean {
  return layoutHeight - height * scale > KEYBOARD_MIN;
}

export interface KeyboardState {
  /** The viewport says the keyboard is up. */
  up: boolean;
  /** A text field took focus and its keyboard hasn't been seen yet. */
  coming: boolean;
}

export type KeyboardEvent =
  /** Focus moved: to a field that brings a keyboard, or anywhere else. */
  | { type: "focus"; text: boolean }
  | { type: "measure"; up: boolean }
  /** `KEYBOARD_WAIT_MS` after a field's focus. */
  | { type: "waited" };

export const KEYBOARD_AT_REST: KeyboardState = { up: false, coming: false };

export function nextKeyboard(
  state: KeyboardState,
  event: KeyboardEvent,
): KeyboardState {
  switch (event.type) {
    case "focus":
      return { up: state.up, coming: event.text && !state.up };
    case "measure":
      // Seen, it's no longer coming: when it goes, it's gone.
      return { up: event.up, coming: event.up ? false : state.coming };
    case "waited":
      return { up: state.up, coming: false };
  }
}

/** The tab bar steps aside for a keyboard that's up or on its way. */
export function hidesTabBar(state: KeyboardState): boolean {
  return state.up || state.coming;
}

/** Fields that bring up the on-screen keyboard. */
const NON_TEXT_INPUTS = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);

export function isTextEntry(el: EventTarget | null): el is HTMLElement {
  if (el instanceof HTMLInputElement)
    return !NON_TEXT_INPUTS.has(el.type) && !el.readOnly;
  if (el instanceof HTMLTextAreaElement) return !el.readOnly;
  return el instanceof HTMLElement && el.isContentEditable;
}

// ---------- the page's one store ----------

let state = KEYBOARD_AT_REST;
let stop: (() => void) | null = null;
const subscribers = new Set<() => void>();

function dispatch(event: KeyboardEvent): void {
  const next = nextKeyboard(state, event);
  if (next.up === state.up && next.coming === state.coming) return;
  state = next;
  for (const subscriber of subscribers) subscriber();
}

function start(): () => void {
  const vv = window.visualViewport;
  let wait: ReturnType<typeof setTimeout> | undefined;
  const measure = () => {
    if (vv)
      dispatch({
        type: "measure",
        up: keyboardCovers({
          layoutHeight: document.documentElement.clientHeight,
          height: vv.height,
          scale: vv.scale,
        }),
      });
  };
  const focus = (text: boolean) => {
    clearTimeout(wait);
    dispatch({ type: "focus", text });
    if (state.coming)
      wait = setTimeout(() => dispatch({ type: "waited" }), KEYBOARD_WAIT_MS);
  };
  const focusIn = (event: FocusEvent) => focus(isTextEntry(event.target));
  // Focus leaving for nowhere (a tap on the page, iOS's ✓) has no focusin.
  const focusOut = (event: FocusEvent) =>
    focus(isTextEntry(event.relatedTarget));
  state = KEYBOARD_AT_REST;
  focus(isTextEntry(document.activeElement));
  measure();
  vv?.addEventListener("resize", measure);
  vv?.addEventListener("scroll", measure);
  window.addEventListener("resize", measure);
  document.addEventListener("focusin", focusIn);
  document.addEventListener("focusout", focusOut);
  return () => {
    clearTimeout(wait);
    vv?.removeEventListener("resize", measure);
    vv?.removeEventListener("scroll", measure);
    window.removeEventListener("resize", measure);
    document.removeEventListener("focusin", focusIn);
    document.removeEventListener("focusout", focusOut);
  };
}

/** For `useSyncExternalStore`: listens only while someone is. */
export function subscribeKeyboard(subscriber: () => void): () => void {
  subscribers.add(subscriber);
  stop ??= start();
  return () => {
    subscribers.delete(subscriber);
    if (subscribers.size > 0) return;
    stop?.();
    stop = null;
  };
}

export function keyboardState(): KeyboardState {
  return state;
}
