import type { Popover } from "@base-ui/react/popover";
import type { RefObject } from "react";
import { quietTooltips } from "./tooltip";

// Where focus goes as a kit popup opens and closes: Base UI's own
// `initialFocus` and `finalFocus`, which callers pass as Base UI documents
// them, wrapped so tooltips stay quiet while focus moves. A tooltip opening
// on that focus would sit over what the person was looking at and take the
// first Esc.

/** Base UI's `initialFocus` or `finalFocus`: every popup takes the same. */
export type FocusTarget = Popover.Popup.Props["finalFocus"];

type FocusFn = Extract<NonNullable<FocusTarget>, (...args: never[]) => unknown>;
type InteractionType = Parameters<FocusFn>[0];
type Resolved = ReturnType<FocusFn>;

/** A close (or open) by mouse, finger or pen, not the keyboard. */
export function byPointer(type: InteractionType): boolean {
  return type === "mouse" || type === "touch" || type === "pen";
}

/**
 * Focuses `element` as the interaction that moved it asks: after a
 * pointer's close, without the focus ring. The browser otherwise carries
 * the ring over from what had focus inside the popup (a text field always
 * shows one), so a trigger closed by a click outside kept its ring and its
 * fill (Feedback, review r10; docs/RULES.md, "mouse close leaves no ring").
 * Base UI does the same for the keyboard's close, with the ring.
 */
function focusFor(element: HTMLElement, type: InteractionType): void {
  if (byPointer(type)) focusWithoutRing(element);
  else element.focus();
}

/** Focus for a pointer's close: no ring (docs/RULES.md, P4). */
export function focusWithoutRing(element: HTMLElement): void {
  element.focus({ preventScroll: true, focusVisible: false });
}

/**
 * Where a closing popup hands focus back, by the trigger it came from:
 * `trigger` itself, now, as `focusFor` says, or Base UI's own default when
 * it's gone.
 */
export function handBack(
  trigger: HTMLElement | null | undefined,
  type: InteractionType,
): Resolved {
  if (!trigger?.isConnected) return true;
  focusFor(trigger, type);
  return false;
}

/**
 * What Base UI would make of `target`; nothing given is its default (or,
 * with `opener`, the element that had focus as it opened, handed back as
 * `handBack` does). An element the caller names takes focus here and now,
 * as Base UI asks: Base UI would focus it a frame later, and the kit's
 * popups have always moved focus as they open (a dialog's main action is
 * focused by the time the dialog shows).
 */
function resolve(
  target: FocusTarget,
  type: InteractionType,
  opener?: RefObject<HTMLElement | null>,
): Resolved {
  if (target === undefined)
    return opener ? handBack(opener.current, type) : true;
  if (typeof target === "boolean") return target;
  const element = typeof target === "function" ? target(type) : target.current;
  if (!(element instanceof HTMLElement)) return element;
  focusFor(element, type);
  return false;
}

/**
 * `initialFocus` that first notes what had focus (the trigger a click
 * focused), so `focusBackQuietly` can hand focus back to it itself.
 */
export function noteOpener(
  target: FocusTarget,
  opener: RefObject<HTMLElement | null>,
): (type: InteractionType) => Resolved {
  return (type) => {
    const active = document.activeElement;
    opener.current =
      active instanceof HTMLElement && active !== document.body ? active : null;
    quietTooltips();
    return resolve(target, type);
  };
}

/** `target`, quieting tooltips first. */
export function focusQuietly(
  target: FocusTarget,
): (type: InteractionType) => Resolved {
  return (type) => {
    quietTooltips();
    return resolve(target, type);
  };
}

/**
 * `finalFocus` for a popup that hands focus back, which Base UI asks once
 * the closing animation ends: if focus has gone on to something else
 * meanwhile (the next field, pressed while a select's list faded), it stays
 * there. Otherwise it goes to `target`, or back to the trigger.
 */
export function focusBackQuietly(
  target: FocusTarget,
  popup: RefObject<HTMLElement | null>,
  opener?: RefObject<HTMLElement | null>,
): (type: InteractionType) => Resolved {
  return (type) => {
    const active = document.activeElement;
    const movedOn =
      active instanceof HTMLElement &&
      active !== document.body &&
      !popup.current?.contains(active);
    quietTooltips();
    if (movedOn) return false;
    return resolve(target, type, opener);
  };
}
