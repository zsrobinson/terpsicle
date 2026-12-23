import { useEffect, useRef } from "react";
import { chordWords } from "~/core/keys/list";

// The keyboard layer (SPEC §3.13): `/` search, `1`–`5` tabs, `Esc` back,
// `⌘Z`/`⇧⌘Z` undo/redo, and `↑`/`↓`/`↵` reserved for previewing sections on
// the calendar. Shortcuts never fire while someone is typing, or on the page
// behind an open dialog or sheet.
//
// Each `useShortcut` adds its own listener. A handler that acts calls
// `event.preventDefault()`, and later listeners skip handled events; effects
// run child-first, so a feature's handler (say, Esc to leave a preview) gets
// the key before the shell's.

/** True when the key belongs to a text field, not to us. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  )
    return true;
  if (target instanceof HTMLInputElement) {
    // Checkboxes and buttons don't take text.
    return ![
      "checkbox",
      "radio",
      "button",
      "submit",
      "reset",
      "range",
      "color",
    ].includes(target.type);
  }
  return false;
}

/** ⌘ on Apple platforms, Ctrl elsewhere. */
export const isApple =
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);

/** How a shortcut reads in a tooltip: "⌘Z" on a Mac, "Ctrl+Z" elsewhere. */
export function modKey(key: string, { shift = false } = {}): string {
  return chordWords({ key, mod: true, shift }, isApple);
}

export interface Chord {
  /** `KeyboardEvent.key`, compared case-insensitively for letters. */
  key: string;
  /** ⌘ on Apple, Ctrl elsewhere. */
  mod?: boolean;
  shift?: boolean;
  /** Also fire while typing (e.g. Esc). Default false. */
  whileTyping?: boolean;
  /** Also fire while a dialog or sheet is open (the list `?` toggles). Default false. */
  overDialogs?: boolean;
}

/** The kit's modal surfaces while they're open (~/ui/dialog, ~/ui/sheet). */
const OPEN_MODAL =
  '[data-slot="dialog-content"][data-open], [data-sheet-viewport] > [data-open]';

/**
 * Whether the key is the one `chord` names. On a layout with no Latin letters
 * (Russian, Greek, Hebrew) ⌘Z's `key` is "я", so there the key's place on the
 * keyboard says which it is, as the browser's own ⌘ shortcuts do.
 */
function sameKey(event: KeyboardEvent, chord: Chord): boolean {
  const key = event.key.toLowerCase();
  if (key === chord.key.toLowerCase()) return true;
  return (
    chord.mod === true &&
    /^[a-z]$/i.test(chord.key) &&
    /^[^\p{ASCII}]$/u.test(key) &&
    event.code === `Key${chord.key.toUpperCase()}`
  );
}

export function matches(event: KeyboardEvent, chord: Chord): boolean {
  if (!sameKey(event, chord)) return false;
  const mod = isApple ? event.metaKey : event.ctrlKey;
  const otherMod = isApple ? event.ctrlKey : event.metaKey;
  if (Boolean(chord.mod) !== mod || otherMod || event.altKey) return false;
  // Shift is implied by some keys ("/" on some layouts); only check it when asked.
  if (chord.shift !== undefined && chord.shift !== event.shiftKey) return false;
  if (chord.mod && chord.shift === undefined && event.shiftKey) return false;
  return true;
}

/** Handlers return true when they acted, so the key stops there. */
export type ShortcutHandler = (event: KeyboardEvent) => boolean | undefined;

export function useShortcut(
  chords: Chord | readonly Chord[],
  handler: ShortcutHandler,
  enabled = true,
): void {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  const list = Array.isArray(chords) ? chords : [chords];
  const signature = JSON.stringify(list);

  useEffect(() => {
    if (!enabled) return;
    const parsed = JSON.parse(signature) as Chord[];
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      const chord = parsed.find((c) => matches(event, c));
      if (!chord) return;
      if (!chord.whileTyping && isTypingTarget(event.target)) return;
      if (!chord.overDialogs && document.querySelector(OPEN_MODAL)) return;
      if (handlerRef.current(event)) event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [signature, enabled]);
}

/**
 * ⌘K (Ctrl K): the search of the product you're in (docs/PRODUCT-MODEL.md
 * §2.4). Each product with a search binds it to its own box. It works from a
 * text field too, since a ⌘ chord types nothing.
 */
export const SEARCH_KEY: Chord = { key: "k", mod: true, whileTyping: true };

/** How the search key reads in a tooltip: "⌘K", or "Ctrl+K". */
export const searchKeyWords = (): string => modKey("K");

/**
 * Takes the keyboard to a search field: what's in it is selected, so typing
 * replaces it, like a browser's address bar. For a shortcut, and once a
 * search has done its job (its course added, or opened and come back from):
 * a click or Tab into the field leaves the caret where it was.
 */
export function focusToReplace(field: HTMLInputElement | null): void {
  field?.focus();
  field?.select();
}

/** Binds ⌘K to this product's search; `focus` returns true when it acted. */
export function useSearchKey(focus: ShortcutHandler, enabled = true): void {
  useShortcut(SEARCH_KEY, focus, enabled);
}
