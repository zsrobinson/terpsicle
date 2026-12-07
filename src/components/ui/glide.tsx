import { cn } from "cn";
import { type RefCallback, useCallback, useRef } from "react";

// The gliding hover highlight (4B, the owner: "everywhere… anywhere we have
// hover… (reasonably, like not for class lists)"). One fill per group that
// slides from item to item under the pointer, and under the keyboard's
// focus, instead of each item lighting up on its own. It fades in where the
// pointer enters and out where it leaves; only the moves between items
// slide. A touch never draws it (a finger has no hover), and Reduce Motion
// turns the slide into a jump (styles.css).
//
// The group is its parent element, which takes `GLIDE_GROUP` (`relative
// isolate`); the fill sits under its items (z -1), so a selected item's own
// fill and every label paint above it. Items inside a group have no hover
// fill of their own.

/** The group's own classes, beside its layout. */
export const GLIDE_GROUP = "relative isolate";

const ITEMS =
  "button:not(:disabled), a[href], [role^='menuitem']:not([data-disabled])";

/**
 * The fill: render it as the group's first child, with `GLIDE_GROUP` on the
 * group. `items` picks what it goes to: by default the group's buttons,
 * links and menu items.
 */
export function GlideFill({ items = ITEMS }: { items?: string }) {
  const fillRef = useRef<HTMLSpanElement | null>(null);
  const cleanup = useRef<(() => void) | null>(null);

  const ref = useCallback<RefCallback<HTMLSpanElement>>(
    (fill) => {
      fillRef.current = fill;
      cleanup.current?.();
      cleanup.current = null;
      const group = fill?.parentElement;
      if (!group) return;
      group.dataset.glide = "";
      let pointerIn = false;
      let shown: Element | null = null;

      const hide = () => {
        const fill = fillRef.current;
        shown = null;
        if (fill) fill.dataset.shown = "false";
      };
      const show = (item: Element) => {
        const fill = fillRef.current;
        if (!fill || item === shown) return;
        const box = item.getBoundingClientRect();
        const home = group.getBoundingClientRect();
        const x = box.left - home.left + group.scrollLeft;
        const y = box.top - home.top + group.scrollTop;
        // From nothing, it appears in place (a fade); from another item, it
        // slides.
        const from = shown;
        if (!from) fill.dataset.instant = "";
        fill.style.transform = `translate(${x}px, ${y}px)`;
        fill.style.width = `${box.width}px`;
        fill.style.height = `${box.height}px`;
        fill.style.borderRadius = getComputedStyle(item).borderRadius;
        if (!from) {
          // Lands in place before the fade starts, then slides from there.
          void fill.offsetWidth;
          delete fill.dataset.instant;
        }
        fill.dataset.shown = "true";
        shown = item;
      };
      const itemAt = (target: EventTarget | null): Element | null => {
        if (!(target instanceof Element)) return null;
        const item = target.closest(items);
        return item && group.contains(item) ? item : null;
      };

      const onMove = (e: PointerEvent) => {
        if (e.pointerType === "touch") return;
        pointerIn = true;
        const item = itemAt(e.target);
        if (item) show(item);
        else hide();
      };
      const onLeave = (e: PointerEvent) => {
        if (e.pointerType === "touch") return;
        pointerIn = false;
        // The keyboard's place, if it's in the group, keeps the fill.
        const focused = document.activeElement;
        const item = focused?.matches(":focus-visible")
          ? itemAt(focused)
          : null;
        if (item) show(item);
        else hide();
      };
      const onFocusIn = (e: FocusEvent) => {
        if (pointerIn) return;
        const target = e.target as Element;
        if (!target.matches(":focus-visible")) return;
        const item = itemAt(target);
        if (item) show(item);
      };
      const onFocusOut = (e: FocusEvent) => {
        if (pointerIn) return;
        if (e.relatedTarget instanceof Node && group.contains(e.relatedTarget))
          return;
        hide();
      };

      group.addEventListener("pointermove", onMove);
      group.addEventListener("pointerleave", onLeave);
      group.addEventListener("focusin", onFocusIn);
      group.addEventListener("focusout", onFocusOut);
      cleanup.current = () => {
        delete group.dataset.glide;
        group.removeEventListener("pointermove", onMove);
        group.removeEventListener("pointerleave", onLeave);
        group.removeEventListener("focusin", onFocusIn);
        group.removeEventListener("focusout", onFocusOut);
      };
    },
    [items],
  );

  return (
    <span
      ref={ref}
      aria-hidden="true"
      data-glide-fill=""
      data-shown="false"
      className={cn(
        "-z-10 pointer-events-none absolute top-0 left-0 bg-hover",
        "transition-[transform,width,height,opacity] duration-(--dur-control) ease-(--ease-sheet)",
        "data-[shown=false]:opacity-0 data-[instant]:transition-opacity",
      )}
    />
  );
}
