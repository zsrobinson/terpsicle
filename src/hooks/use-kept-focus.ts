import { useEffect, useLayoutEffect, useRef } from "react";

/**
 * Keeps the keyboard's place in a list whose rows come and go under it. When
 * the focused control's row leaves the page (deleted, moved, checked off),
 * the browser drops focus to the top of the page: this gives it to the same
 * row wherever that is now, or to the one in its place. Only for a focus you
 * can see, so a mouse or a finger never sets one off, and only while `place`
 * (the week, say) is the same, since another page of rows isn't this one.
 */
export function useKeptFocus({
  row,
  target,
  place = "",
}: {
  /** The attribute on each row, whose value is the row's own: "data-task". */
  row: string;
  /** What in a row takes focus; the row itself, unless said. */
  target?: string;
  place?: string;
}): void {
  const held = useRef<{
    control: Element;
    key: string | null;
    at: number;
    place: string;
  } | null>(null);
  const latest = useRef(place);
  useLayoutEffect(() => {
    latest.current = place;
  });

  useEffect(() => {
    const onFocus = ({ target: control }: FocusEvent) => {
      if (!(control instanceof Element)) return;
      // A row's own menu or form: closing it comes back to the row.
      if (control.closest("[data-floating]")) return;
      const own = control.closest(`[${row}]`);
      held.current =
        own && control.matches(":focus-visible")
          ? {
              control,
              key: own.getAttribute(row),
              at: [...document.querySelectorAll(`[${row}]`)].indexOf(own),
              place: latest.current,
            }
          : null;
    };
    const forget = () => {
      held.current = null;
    };
    document.addEventListener("focusin", onFocus);
    document.addEventListener("pointerdown", forget, true);
    return () => {
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("pointerdown", forget, true);
    };
  }, [row]);

  // After every render: what took the row away is a change to the list.
  useLayoutEffect(() => {
    const lost = held.current;
    if (!lost || lost.control.isConnected) return;
    if (document.activeElement !== document.body) return;
    held.current = null;
    if (lost.place !== place) return;
    const rows = [...document.querySelectorAll(`[${row}]`)];
    const same = rows.find((r) => r.getAttribute(row) === lost.key);
    const near = [...rows.slice(lost.at), ...rows.slice(0, lost.at).reverse()];
    for (const next of same ? [same, ...near] : near) {
      const control = target === undefined ? next : next.querySelector(target);
      if (!(control instanceof HTMLElement)) continue;
      control.focus();
      return;
    }
  });
}
