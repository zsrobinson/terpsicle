import { useRouter } from "@tanstack/react-router";
import { type RefObject, useEffect, useRef } from "react";

// Keyboard focus follows a workbench's drill-ins (docs/RULES.md §8): opening
// one moves focus into it, and going back returns focus to whatever opened it.
// Opening with nothing focused (a restored or deep-linked drill-in) leaves
// focus alone.

/**
 * Marks what opens a drill-in, for a sidebar that unmounts the view under
 * one (Plan's): the row is drawn again on the way back, and found by this.
 */
export const opensDrill = (drill: string) => ({ "data-opens": drill });

/** How long a view drawn again on the way back has to bring its row. */
const REDRAW_MS = 1000;

/**
 * `stack` names each open drill-in, the top one last. The open one's box
 * carries `data-layer` and `data-active` and takes focus (`tabIndex={-1}`),
 * as `container` does where nothing is open.
 */
export function useDrillFocus(
  containerRef: RefObject<HTMLElement | null>,
  stack: readonly string[],
) {
  // What had focus when each level opened, by depth.
  const openers = useRef<(Element | null)[]>([]);
  // Focus as the URL moved: the history tells its subscribers at once, while
  // focus is still on the control that opened (or closed) the level; the
  // views change a moment later, once the route has loaded.
  const atMove = useRef<{ focused: Element | null; inside: boolean }>({
    focused: null,
    inside: false,
  });
  const router = useRouter();
  useEffect(() => {
    // A menu's item goes with its menu: what had focus before the menu (its
    // button, or the row it was opened on) is what opened the drill-in.
    let outside: Element | null = null;
    const onFocusIn = (e: FocusEvent) => {
      const at = e.target;
      if (at instanceof Element && !at.closest("[role=menu]")) outside = at;
    };
    document.addEventListener("focusin", onFocusIn);
    const unsubscribe = router.history.subscribe(() => {
      const at = document.activeElement;
      const focused = at?.closest("[role=menu]") ? outside : at;
      atMove.current = {
        focused: focused === document.body ? null : focused,
        inside: containerRef.current?.contains(focused) ?? false,
      };
    });
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      unsubscribe();
    };
  }, [router, containerRef]);

  const now = JSON.stringify(stack);
  const previous = useRef(now);
  useEffect(() => {
    const prev = JSON.parse(previous.current) as string[];
    const open = JSON.parse(now) as string[];
    if (previous.current === now) return;
    previous.current = now;
    const { focused, inside } = atMove.current;
    atMove.current = { focused: null, inside: false };
    let move: "into" | "back" | null = null;
    if (open.length > prev.length) {
      openers.current[open.length - 1] = focused;
      move = focused ? "into" : null;
    } else if (open.length < prev.length) {
      openers.current.length = open.length + 1;
      // A rail tab or shortcut from outside keeps focus where it is.
      move = inside || !focused ? "back" : null;
    } else if (inside && open.at(-1) !== prev.at(-1)) {
      // Replaced by a different view; a sub-tab change keeps focus.
      move = "into";
    }
    const container = containerRef.current;
    if (!move || !container) return;
    const active =
      container.querySelector<HTMLElement>("[data-layer][data-active]") ??
      container;
    if (move === "into") {
      active.focus({ preventScroll: true });
      return;
    }
    const opener = openers.current[open.length];
    openers.current.length = open.length;
    // Closed by going to another tool, where something has focus already (a
    // search key, to Search's field): it stays there. Its opener is behind
    // that tool, or there was none (a reload, a link).
    const at = document.activeElement;
    const elsewhere =
      !opener || (opener.isConnected && opener.closest("[inert]") !== null);
    if (elsewhere && at !== active && active.contains(at)) return;
    if (
      opener instanceof HTMLElement &&
      opener.isConnected &&
      !opener.closest("[inert]")
    ) {
      // A kept layer already has its place. Refocusing before the drawer
      // finishes rising would center the row in the shorter details view.
      opener.focus({ preventScroll: active.contains(opener) });
      // Back in a search field, what's typed next is the next search.
      if (opener instanceof HTMLInputElement) opener.select();
      // One that's there but not drawn takes no focus, so the layer does.
      if (document.activeElement === opener) return;
    }
    active.focus({ preventScroll: true });
    const name = opener?.closest("[data-opens]")?.getAttribute("data-opens");
    if (!name) return;
    const again = () => {
      const row = [
        ...container.querySelectorAll<HTMLElement>("[data-opens]"),
      ].find((el) => el.dataset.opens === name);
      row?.focus({ preventScroll: false });
      return row !== undefined;
    };
    if (again()) return;
    // Its view is on its way. Anyone who moves focus meanwhile keeps it.
    const drawn = new MutationObserver(() => {
      if (document.activeElement !== active || again()) drawn.disconnect();
    });
    drawn.observe(container, { childList: true, subtree: true });
    const late = window.setTimeout(() => drawn.disconnect(), REDRAW_MS);
    return () => {
      drawn.disconnect();
      window.clearTimeout(late);
    };
  }, [now, containerRef]);
}
