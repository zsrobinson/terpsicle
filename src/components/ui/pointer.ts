// What a list reads off a pointer: whether it hovers, and whether it moved.
// One answer for the gliding fill (./glide) and for the rows that mark what
// Enter picks, so the fill and the pick never take different pointers.

/** A pointer event as the DOM sends it, or React's copy of one. */
type Pointed = Pick<PointerEvent, "pointerType" | "buttons">;

/** Not a finger, nor a pen on the glass: those press what they're on. */
export function hovers(e: Pointed): boolean {
  if (e.pointerType === "touch") return false;
  return !(e.pointerType === "pen" && e.buttons !== 0);
}

// The last `pointermove` on the page, and whether the pointer was somewhere
// else before it. Rows drawn or scrolled under a pointer at rest can send one
// of their own (it depends on the browser), so its type alone doesn't say.
let at: { x: number; y: number } | null = null;
let latest: { event: Event; moved: boolean } | null = null;

if (typeof window !== "undefined")
  // On the window and first, so it's been read by the time a row asks.
  window.addEventListener(
    "pointermove",
    (e) => {
      if (!hovers(e)) return;
      const moved = at === null || at.x !== e.clientX || at.y !== e.clientY;
      latest = { event: e, moved };
      at = { x: e.clientX, y: e.clientY };
    },
    { capture: true, passive: true },
  );

/** Whether this is a hovering pointer that moved, not a list that did. */
export function pointerMoved(e: PointerEvent): boolean {
  if (e.type !== "pointermove" || !hovers(e)) return false;
  return latest?.event !== e || latest.moved;
}
