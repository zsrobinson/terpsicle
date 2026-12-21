import { type PointerEvent, useRef } from "react";

/** The screen's edges are the browser's: its swipe back starts there. */
const EDGE = 24;
/** How far a finger goes sideways before it means it. */
const FAR = 48;

/**
 * A finger's sideways swipe over something that scrolls up and down, as the
 * handlers to spread on it. Give it `touch-pan-y touch-pinch-zoom`: the
 * browser then keeps the up and down (its scroll, a drawer's drag) and the
 * pinch, and cancels this one as either starts. Never from the screen's edges, where the browser's own Back is.
 */
export function useSidewaysSwipe(onSwipe: (to: "left" | "right") => void) {
  const start = useRef<{ id: number; x: number; y: number } | null>(null);
  const end = () => {
    start.current = null;
  };
  return {
    onPointerDown: (e: PointerEvent) => {
      const { clientX: x, clientY: y, pointerId: id } = e;
      const inside = x >= EDGE && x <= window.innerWidth - EDGE;
      // A second finger (a pinch) isn't a swipe.
      start.current =
        e.pointerType === "touch" && e.isPrimary && inside
          ? { id, x, y }
          : null;
    },
    onPointerUp: (e: PointerEvent) => {
      const from = start.current;
      end();
      if (!from || from.id !== e.pointerId) return;
      const dx = e.clientX - from.x;
      const dy = e.clientY - from.y;
      if (Math.abs(dx) < FAR || Math.abs(dx) < 2 * Math.abs(dy)) return;
      onSwipe(dx < 0 ? "left" : "right");
    },
    onPointerCancel: end,
  };
}
