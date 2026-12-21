import { type RefObject, useEffect, useRef } from "react";
import type { DrawerSnap } from "~/core/schema";
import type { ToastWords } from "~/ui/toast";

// Over a raised drawer a toast rests on the panel's foot (styles.css), which
// is where the row it's about often is: the section just added sat under
// "Added CMSC330 0101". The row scrolls clear of it, and while it's up the
// list has that much more at its end, so its last rows can too.

/** How far over the panel's foot a toast rests, and what's left above it. */
const LIFT: Record<Exclude<DrawerSnap, "peek">, number> = { half: 8, full: 16 };
const ABOVE = 8;

/** Frames to wait for sonner to draw a toast its store already has. */
const FRAMES = 30;

const FRONT_TOAST =
  '[data-sonner-toast][data-front="true"]:not([data-removed="true"])';

/** The panel on screen's scroll area: hidden layers stay laid out, inert. */
function openScroller(drawer: HTMLElement): HTMLElement | null {
  return (
    [...drawer.querySelectorAll<HTMLElement>("[data-panel-body]")].find(
      (el) => el.clientHeight > 0 && !el.closest("[inert]"),
    ) ?? null
  );
}

/**
 * Where the headers pinned over `row` end, once the list has scrolled under
 * them: a section's bar, then its group's (~/components/panel). A header
 * pins for as long as what holds it is there, so only those whose holder
 * has the row in it.
 */
export function pinnedTop(scroller: HTMLElement, row: Element): number {
  const top = scroller.getBoundingClientRect().top;
  const ends = [...scroller.querySelectorAll<HTMLElement>("*")].flatMap(
    (el) => {
      if (!el.parentElement?.contains(row) || el.contains(row)) return [];
      const { position, top: at } = getComputedStyle(el);
      return position === "sticky"
        ? [top + (Number.parseFloat(at) || 0) + el.offsetHeight]
        : [];
    },
  );
  return Math.max(top, ...ends);
}

/**
 * How far to scroll so `row` ends above what covers the last `cover` px of
 * its scroll area: 0 when it's clear already, or was out of sight anyway.
 * Never so far that its first line goes: with no room for both ends, that
 * one shows, scrolled back down to if it has to be.
 */
export function scrollClear(
  row: { top: number; bottom: number },
  area: { top: number; bottom: number },
  cover: number,
): number {
  const edge = area.bottom - cover;
  if (row.bottom <= edge || row.top >= area.bottom) return 0;
  return Math.min(row.bottom - edge, row.top - area.top);
}

/** Gives the list back its own end, once that moves nothing on screen. */
function release(scroller: HTMLElement): () => void {
  const settle = () => {
    const cover = Number.parseFloat(
      scroller.style.getPropertyValue("--toast-cover"),
    );
    const left =
      scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop;
    if (left < cover) return;
    stop();
    scroller.style.removeProperty("--toast-cover");
  };
  const stop = () => scroller.removeEventListener("scroll", settle);
  scroller.addEventListener("scroll", settle, { passive: true });
  settle();
  return stop;
}

export function useClearOfToast(
  drawer: RefObject<HTMLElement | null>,
  toast: ToastWords | null,
  snap: DrawerSnap,
): void {
  // What was pressed last: what the toast is most likely about.
  const pressed = useRef<Element | null>(null);
  useEffect(() => {
    const onDown = (event: PointerEvent) => {
      const at = event.target;
      pressed.current =
        at instanceof Element && drawer.current?.contains(at)
          ? (at.closest("[data-row-size]") ?? at.closest("button, a"))
          : null;
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [drawer]);

  const releasing = useRef<(() => void) | null>(null);
  const words = toast && `${toast.id} ${toast.message}`;
  useEffect(() => {
    if (words === null || snap === "peek") return;
    let scroller: HTMLElement | null = null;
    let frame = 0;
    const place = (tries: number) => {
      const front = document.querySelector<HTMLElement>(FRONT_TOAST);
      // Its words change a moment after the store's, so never the first look.
      if (!front || tries < 2) {
        if (tries < FRAMES)
          frame = requestAnimationFrame(() => place(tries + 1));
        return;
      }
      scroller = drawer.current && openScroller(drawer.current);
      if (!scroller) return;
      releasing.current?.();
      const cover = front.offsetHeight + LIFT[snap] + ABOVE;
      scroller.style.setProperty("--toast-cover", `${cover}px`);
      const row =
        pressed.current?.isConnected && scroller.contains(pressed.current)
          ? pressed.current
          : // Picked on the week: the row that's now the schedule's own.
            scroller.querySelector('[data-section][aria-current="true"]');
      if (!row) return;
      const by = scrollClear(
        row.getBoundingClientRect(),
        {
          top: pinnedTop(scroller, row),
          bottom: scroller.getBoundingClientRect().bottom,
        },
        cover,
      );
      const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (by !== 0)
        scroller.scrollBy({ top: by, behavior: still ? "auto" : "smooth" });
    };
    place(0);
    return () => {
      cancelAnimationFrame(frame);
      if (scroller) releasing.current = release(scroller);
    };
  }, [words, snap, drawer]);
}
