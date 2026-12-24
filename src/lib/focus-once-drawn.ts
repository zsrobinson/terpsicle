// Where the keyboard goes when a menu moves or removes the row it was opened
// from: to the row in its new place, or to what's next, never back to the top
// of the page (docs/RULES.md §8).

import { isDrawn } from "~/ui/is-drawn";
import { focusWithoutRing } from "~/ui/popup-focus";

/** The focus `focusOnceDrawn` still owes: one at a time, the latest. */
let owedFocus = 0;

/**
 * Lets go of a focus still owed to a row. Opening a grade picker calls it:
 * reopened within a few frames of a pick, the picker had its focus taken
 * back to the row's grade behind it.
 */
export function dropOwedFocus(): void {
  cancelAnimationFrame(owedFocus);
}

type Find = () => HTMLElement | null | undefined;

// Whether the last press was a pointer's: a menu's item says only that it was
// picked. A press also lets go of a focus still owed: someone who has moved on
// already isn't pulled back, to act on a row they'd left.
let pressedByPointer = false;
if (typeof window !== "undefined")
  for (const type of ["pointerdown", "keydown"] as const)
    window.addEventListener(
      type,
      () => {
        pressedByPointer = type === "pointerdown";
        dropOwedFocus();
      },
      { capture: true, passive: true },
    );

/**
 * Focus in a toast (its Undo) was put there: a menu never hands it back to
 * one (`stillHere`, ~/ui/action-menu), and a screen reader moves it without a
 * press.
 */
const inToast = () =>
  Boolean(document.activeElement?.closest("[data-sonner-toaster]"));

/** Focuses `control` as the last press asks: after a pointer's, no ring. */
export function focusAsPressed(control: HTMLElement): void {
  if (pressedByPointer) focusWithoutRing(control);
  else control.focus();
}

/** Focuses what `find` finds once it's drawn, for a few frames. */
export function focusOnceDrawn(
  find: Find,
  focus = (control: HTMLElement) => control.focus(),
  frames = 30,
): void {
  dropOwedFocus();
  owedFocus = requestAnimationFrame(() => {
    if (inToast()) return;
    const control = find();
    if (control) {
      if (document.activeElement !== control) focus(control);
      // The popup closing may hand focus back to where it opened: once more.
      if (frames > 25) focusOnceDrawn(find, focus, frames - 1);
    } else if (frames > 0) focusOnceDrawn(find, focus, frames - 1);
  });
}

/**
 * A row's controls say whose row it is with `data-row-of` ("course:CMSC351"):
 * its ⋯, and what opens it, for touch, where most rows have no ⋯.
 */
function drawnControls(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>("[data-row-of]")].filter(
    (el) => isDrawn(el),
  );
}

const rowOf = (el: HTMLElement) => el.dataset.rowOf ?? "";

/**
 * Focuses the first of `ids` that has a control drawn, or `otherwise`'s. For
 * a pointer nothing scrolls, no ring shows, and with no row left focus is let
 * go: `otherwise` may be a field that opens as it's focused.
 */
function focusFirst(ids: readonly string[], otherwise?: Find): void {
  const quiet = pressedByPointer;
  focusOnceDrawn(
    () => {
      const drawn = drawnControls();
      for (const id of ids) {
        // Last, as a row's ⋯ is after what opens it.
        const control = drawn.findLast((el) => rowOf(el) === id);
        if (control) return control;
      }
      return quiet ? null : otherwise?.();
    },
    quiet ? focusWithoutRing : undefined,
  );
}

/** The other rows of its kind, nearest first: those after it, then before. */
function rowsBy(id: string): string[] | null {
  const kind = id.slice(0, id.indexOf(":") + 1);
  const ids = [...new Set(drawnControls().map(rowOf))].filter((other) =>
    other.startsWith(kind),
  );
  const at = ids.indexOf(id);
  if (at < 0) return null;
  return [...ids.slice(at + 1), ...ids.slice(0, at).reverse()];
}

/**
 * Runs `send` without letting it stop what comes after: both are called just
 * before a menu's action, which matters more than where focus goes.
 */
function safely(send: () => void): void {
  try {
    send();
  } catch (error) {
    console.error(error);
  }
}

/**
 * Focuses a row's ⋯ where its menu is about to move it, or, moved out of
 * sight (a Sunday's task, a day later), the row after it.
 */
export function focusMovedRow(id: string): void {
  safely(() => focusFirst([id, ...(rowsBy(id) ?? [])]));
}

/**
 * Focuses the row after one its menu is about to remove, or the one before,
 * or, with none of its kind left, what `otherwise` finds.
 */
export function focusPastRow(id: string, otherwise: Find): void {
  safely(() => {
    const near = rowsBy(id);
    if (near) focusFirst(near, otherwise);
  });
}
