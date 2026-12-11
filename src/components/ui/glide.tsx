import { cn } from "cn";
import { type RefCallback, useCallback, useRef } from "react";
import {
  type Box,
  GLIDE_STAY,
  glideAxis,
  glideIndex,
  glideMove,
  glideStep,
} from "~/core/glide";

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
// fill of their own (styles.css turns a glide item's `hover:bg-hover` off).
//
// Which item it sits under is geometry, not the element under the pointer
// (~/core/glide): the gap between two rows belongs to the nearer
// one, so the fill never blinks out between them. Over what isn't an item
// (a group's label, a separator) it waits on the last item until the pointer reaches the next. It
// hides only where the pointer leaves the group, or in the padding before
// the first item or after the last.
//
// The keyboard drives it too: focus that moves by arrow keys, and an item
// highlighted without focus (a menu's or a listbox's active option), take
// the fill wherever the pointer rests. That item draws no fill of its own
// inside a group, so there's only ever one layer (styles.css).
//
// And the arrow keys move focus: every group is a roving list (~/core/glide
// keys), item to item, Home and End to its ends, skipping what's disabled
// or unseen, without scrolling the page. An item that isn't focusable
// itself (a course's row) is reached at its main control, never the small
// ones beside it (a color dot, a ⋯). Lists that move by arrow keys already
// (a menu, a listbox, a radio group, a field) keep their own.

/** The group's own classes, beside its layout. */
export const GLIDE_GROUP = "relative isolate";

/**
 * What the fill goes to by default: the group's buttons, links, menu and
 * select items, and anything marked `data-glide-item` (a `ListRow`).
 */
const ITEMS =
  "button:not(:disabled), a[href], [role^='menuitem']:not([data-disabled]), [role='option']:not([data-disabled]), [data-glide-item]";

/**
 * What isn't an item and takes the gap it sits in: a separator, a group's
 * label (`data-glide-skip`: the kit's menu labels and group headers), a
 * heading. Items inside one aren't the group's.
 */
const BLOCKERS =
  "[role='separator'], [data-glide-skip], h2, h3, h4, h5, h6, [role='heading']";

/** Controls inside a skipped row: the row is a place of its own. */
const CONTROLS =
  "button, a[href], input, select, [role^='menuitem'], [role='radio']";

/**
 * An item that wears the hover's own fill as its selected look (a rail tab,
 * a current row, a chosen chip: docs/RULES.md, C3). The gliding fill slides
 * on under every selected item rather than fading around it (review r9:
 * crossing the open product or rail tab faded out and back in), so over one
 * of these the item lets go of its own copy (`data-glide-covered`,
 * styles.css) and the fill stands in for it: one layer, the same look, and
 * hovering it changes nothing. A selected item on a surface of its own (a
 * tinted product tab, the bar's open plan tab on paper) covers the fill.
 */
const SAME_AS_FILL = ".bg-hover-weak";

/** The attributes that say an item is selected, or isn't any more. */
const SELECTION = [
  "class",
  "aria-current",
  "aria-pressed",
  "aria-checked",
  "aria-expanded",
  "data-state",
  "data-popup-open",
];

/** What focus can land on. */
const FOCUSABLE =
  "button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex='-1'])";

/** An item the arrow keys pass over. */
const INERT =
  "[aria-disabled='true'], [data-disabled]:not([data-disabled='false']), [inert]";

/**
 * Where the arrow keys are someone else's: a field's caret, and the widgets
 * that rove by them already (Base UI's menus, listboxes, radio groups,
 * tabs, sliders).
 */
const OWN_ARROWS =
  "input, textarea, select, [contenteditable]:not([contenteditable='false']), [role='menu'], [role='menubar'], [role='listbox'], [role='radiogroup'], [role='tablist'], [role='grid'], [role='tree'], [role='treegrid'], [role='toolbar'], [role='combobox'], [role='slider'], [role='spinbutton']";

/** Whether `el` is drawn: not `display: none`, nor `visibility: hidden`. */
const seen = (el: Element) =>
  typeof el.checkVisibility === "function"
    ? el.checkVisibility({ visibilityProperty: true })
    : true;

/**
 * Where focus lands on `item`: the item, when it takes focus; else its
 * main control, marked `data-glide-focus` or the largest (a row's button
 * that covers it, not the color dot or the ⋯ beside it).
 */
function focusTarget(item: Element): HTMLElement | null {
  if (item.matches(FOCUSABLE)) return item instanceof HTMLElement ? item : null;
  const marked = item.querySelector<HTMLElement>("[data-glide-focus]");
  if (marked && seen(marked)) return marked;
  let best: HTMLElement | null = null;
  let most = -1;
  for (const el of item.querySelectorAll<HTMLElement>(FOCUSABLE)) {
    if (!seen(el) || el.closest(INERT)) continue;
    const box = el.getBoundingClientRect();
    const area = box.width * box.height;
    if (area > most) {
      best = el;
      most = area;
    }
  }
  return best;
}

/**
 * The fill: render it as the group's first child, with `GLIDE_GROUP` on the
 * group. `items` picks what it goes to. `deep`: the group's buttons sit
 * inside wrappers of their own (a bar's status and account cluster), not
 * directly in the group, and step aside from their own hover all the same
 * (`data-glide-deep`, styles.css).
 */
export function GlideFill({
  items = ITEMS,
  deep = false,
  className,
}: {
  items?: string;
  deep?: boolean;
  /** Its fill, where the weak hover isn't a step off the surface (a segmented control's track). */
  className?: string;
}) {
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
      if (deep) group.dataset.glideDeep = "";
      let pointerIn = false;
      let shown: Element | null = null;

      // An item that changes size or place under the fill (a top bar tab
      // whose name slides open) takes the fill with it, frame by frame.
      // Only a real change: observing an item reports it once at the start,
      // which mustn't cut short the slide onto it.
      let placed = "";
      const follow =
        typeof ResizeObserver === "undefined"
          ? null
          : new ResizeObserver(() => {
              if (shown && rect(shown) !== placed) place(shown, true);
            });
      const rect = (item: Element) => {
        const box = item.getBoundingClientRect();
        return `${box.left},${box.top},${box.width},${box.height}`;
      };

      // The item the fill stands in for, while it's over one that wears
      // the fill's own look; checked again when the item's state changes
      // under it (a rail tab clicked while the pointer rests on it).
      let covered: HTMLElement | null = null;
      const cover = (item: Element | null) => {
        const next =
          item instanceof HTMLElement && item.matches(SAME_AS_FILL)
            ? item
            : null;
        if (next === covered) return;
        if (covered) delete covered.dataset.glideCovered;
        covered = next;
        if (covered) covered.dataset.glideCovered = "";
      };
      const selection =
        typeof MutationObserver === "undefined"
          ? null
          : new MutationObserver(() => cover(shown));

      // Clears at once (docs/RULES.md, R-B): nothing holds it. An item whose
      // submenu is open draws its own fill (`data-popup-open`), as Rhea's
      // open sub-trigger does, so it stays lit without the glide.
      const hide = () => {
        const fill = fillRef.current;
        if (shown) follow?.unobserve(shown);
        shown = null;
        selection?.disconnect();
        cover(null);
        if (fill) fill.dataset.shown = "false";
      };
      /** Puts the fill over `item`: in a slide, or at once. */
      const place = (item: Element, instant: boolean) => {
        const fill = fillRef.current;
        if (!fill) return;
        const box = item.getBoundingClientRect();
        const home = group.getBoundingClientRect();
        const x = box.left - home.left + group.scrollLeft;
        const y = box.top - home.top + group.scrollTop;
        if (instant) fill.dataset.instant = "";
        // Inside the group's client box: a fill wider than a scroller's
        // content would give it a sideways scrollbar of its own.
        const room = Math.min(
          group.scrollWidth - x,
          group.clientWidth + group.scrollLeft - x,
        );
        const width =
          group.clientWidth > 0
            ? Math.max(0, Math.min(box.width, room))
            : box.width;
        fill.style.transform = `translate(${x}px, ${y}px)`;
        fill.style.width = `${width}px`;
        fill.style.height = `${box.height}px`;
        fill.style.borderRadius = getComputedStyle(item).borderRadius;
        placed = rect(item);
        if (instant) {
          // Lands in place before the next change, which slides from there.
          void fill.offsetWidth;
          delete fill.dataset.instant;
        }
      };
      const show = (item: Element) => {
        const fill = fillRef.current;
        if (!fill || item === shown) return;
        // From nothing, it appears in place (a fade); from another item, it
        // slides.
        place(item, !shown);
        fill.dataset.shown = "true";
        if (shown) follow?.unobserve(shown);
        follow?.observe(item);
        shown = item;
        cover(item);
        selection?.disconnect();
        selection?.observe(item, {
          attributes: true,
          attributeFilter: SELECTION,
        });
      };

      /**
       * Whether `el` sits in a list of its own inside this one (a bar's
       * search field's suggestions), rather than in this group's items.
       */
      const nested = (el: Element) => {
        const inner = el.closest("[data-glide]");
        return inner !== null && inner !== group && group.contains(inner);
      };
      /** The group's own items: an item inside another (a row's button) isn't one. */
      const groupItems = () =>
        [...group.querySelectorAll(items)].filter((item) => {
          const outer = item.parentElement?.closest(items);
          return !(outer && group.contains(outer)) && !nested(item);
        });
      /** The item `node` is in, if it's in one of the group's own. */
      const itemOf = (node: Element): Element | null => {
        let item = node.closest(items);
        // Climb to the outermost item inside the group (a row, not its button).
        while (item) {
          const outer = item.parentElement?.closest(items);
          if (!outer || !group.contains(outer)) break;
          item = outer;
        }
        if (!item || !group.contains(item)) return null;
        // An item of a list inside this one is that list's to fill.
        if (nested(item)) return null;
        // An item inside a skipped row (a row with controls of its own) isn't one.
        const skipped = item.closest(BLOCKERS);
        return skipped && group.contains(skipped) ? null : item;
      };
      const boxOf = (el: Element): Box => el.getBoundingClientRect();

      /**
       * The item for a pointer at (x, y) over `target`; null for none (the
       * fill hides), or "stay" (it waits on the item it's on).
       */
      const itemAt = (
        target: Element,
        x: number,
        y: number,
      ): Element | "stay" | null => {
        const direct = itemOf(target);
        if (direct) return direct;
        // Over a list inside this one, which draws its own fill: this
        // one goes, so there's never two.
        if (nested(target)) return null;
        // Over a label, a separator, a heading or a row of its own: wait.
        const blocker = target.closest(BLOCKERS);
        if (blocker && group.contains(blocker))
          // A skipped row with controls of its own is somewhere else: the fill leaves the item above. Words alone (a
          // label, a separator) it waits over.
          return blocker.querySelector(CONTROLS) ? null : "stay";
        // Over words that aren't in an item, nor around any (a hint line).
        if (target !== group && !target.querySelector(items)) return "stay";
        // In a gap, or the group's padding: the geometry decides.
        // Only what's drawn: an item hidden at this width (a bar's phone
        // control) has no box to be near.
        const all = groupItems().filter(
          (item) => itemOf(item) === item && seen(item),
        );
        const blockers = [...group.querySelectorAll(BLOCKERS)].map(boxOf);
        const index = glideIndex({ x, y }, all.map(boxOf), blockers);
        if (index === GLIDE_STAY) return "stay";
        const item = all[index];
        if (!item) return null;
        // Empty space beside an item (a footer's room right of its last
        // link) isn't that item's: only the gap between two items along
        // the list is (R-B).
        const box = boxOf(item);
        const across = glideAxis(all.map(boxOf)) === "y";
        const inside = across
          ? x >= box.left && x <= box.right
          : y >= box.top && y <= box.bottom;
        return inside ? item : null;
      };

      const onMove = (e: PointerEvent) => {
        if (e.pointerType === "touch") return;
        pointerIn = true;
        const item =
          e.target instanceof Element
            ? itemAt(e.target, e.clientX, e.clientY)
            : null;
        if (item === "stay") return;
        if (item) show(item);
        else hide();
      };
      const onLeave = (e: PointerEvent) => {
        if (e.pointerType === "touch") return;
        pointerIn = false;
        // The keyboard's place, if it's in the group, keeps the fill.
        const focused = document.activeElement;
        const item = focused?.matches(":focus-visible")
          ? itemOf(focused)
          : null;
        if (item) show(item);
        else hide();
      };
      // The keyboard moves the fill wherever the pointer rests: an arrow
      // key's focus is where the person is looking now.
      const onFocusIn = (e: FocusEvent) => {
        const target = e.target;
        if (!(target instanceof Element) || !target.matches(":focus-visible"))
          return;
        const item = itemOf(target);
        if (item) show(item);
        // Focus on a control that isn't an item (one in a skipped row): the
        // fill doesn't stay behind on the item it left.
        else if (group.contains(target)) hide();
      };
      // On the window, after the page's own handlers (React's, at the
      // root), so a key one of them took (`preventDefault`: a field's
      // Enter, a menu trigger's arrow) is theirs.
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.shiftKey) return;
        const move = glideMove(e.key);
        const target = e.target;
        if (!move || !(target instanceof Element)) return;
        // A list inside this one (a menu's submenu) moves itself.
        if (target.closest("[data-glide]") !== group) return;
        if (target.closest(OWN_ARROWS)) return;
        const current = itemOf(target);
        if (!current) return;
        const stops = groupItems().filter(
          (item) =>
            itemOf(item) === item &&
            (item === current ||
              (seen(item) &&
                !item.matches(INERT) &&
                focusTarget(item) !== null)),
        );
        const from = stops.indexOf(current);
        if (from < 0) return;
        // Not the page's scroll, even at an end.
        e.preventDefault();
        const next = stops[glideStep(from, stops.length, move)];
        if (!next || next === current) return;
        // Focused from a key, so it's `:focus-visible`, and the fill
        // follows it (`onFocusIn`).
        const options: FocusOptions & { focusVisible?: boolean } = {
          focusVisible: true,
        };
        focusTarget(next)?.focus(options);
      };
      const onFocusOut = (e: FocusEvent) => {
        if (pointerIn) return;
        if (e.relatedTarget instanceof Node && group.contains(e.relatedTarget))
          return;
        hide();
      };

      // An item highlighted without focus moving (a menu's active item, a
      // listbox's option under the arrow keys) takes the fill.
      const HIGHLIGHT =
        "[data-highlighted], [aria-selected='true'], [data-state='previewed']";
      const highlights =
        typeof MutationObserver === "undefined"
          ? null
          : new MutationObserver((records) => {
              // The element that just lit, not one lit all along (a
              // selected tab's `aria-selected`), nor one whose attribute was
              // only set again to what it was (a select re-rendering its
              // chosen option). A highlight (`data-highlighted`, a preview)
              // outranks a selection.
              const lit = (attr: string) => {
                for (let i = records.length - 1; i >= 0; i--) {
                  const record = records[i];
                  const el = record?.target;
                  if (!record || !(el instanceof Element)) continue;
                  if (record.attributeName !== attr) continue;
                  if (record.oldValue === el.getAttribute(attr)) continue;
                  if (el.matches(HIGHLIGHT)) return el;
                }
                return null;
              };
              const el =
                lit("data-highlighted") ??
                lit("data-state") ??
                lit("aria-selected");
              if (el) {
                const item = itemOf(el);
                if (item) show(item);
                return;
              }
              // The highlight went out, and no pointer or focus holds the
              // fill: it goes too.
              if (!pointerIn && shown && !group.querySelector(":focus-visible"))
                hide();
            });
      highlights?.observe(group, {
        subtree: true,
        attributes: true,
        attributeFilter: ["data-highlighted", "aria-selected", "data-state"],
        attributeOldValue: true,
      });

      group.addEventListener("pointermove", onMove);
      // A pointer that stops still while something over it goes away (a
      // submenu closing as it jumped back to the menu) moves no more; the
      // browser's `pointerover` for what's now under it takes the fill there.
      group.addEventListener("pointerover", onMove);
      group.addEventListener("pointerleave", onLeave);
      group.addEventListener("focusin", onFocusIn);
      group.addEventListener("focusout", onFocusOut);
      window.addEventListener("keydown", onKeyDown);
      cleanup.current = () => {
        window.removeEventListener("keydown", onKeyDown);
        follow?.disconnect();
        highlights?.disconnect();
        selection?.disconnect();
        cover(null);
        delete group.dataset.glide;
        delete group.dataset.glideDeep;
        group.removeEventListener("pointermove", onMove);
        group.removeEventListener("pointerover", onMove);
        group.removeEventListener("pointerleave", onLeave);
        group.removeEventListener("focusin", onFocusIn);
        group.removeEventListener("focusout", onFocusOut);
      };
    },
    [items, deep],
  );

  return (
    <span
      ref={ref}
      aria-hidden="true"
      data-glide-fill=""
      data-shown="false"
      className={cn(
        "-z-10 pointer-events-none absolute top-0 left-0 bg-hover-weak",
        // Quick and decelerating: the fill reaches the row the pointer is
        // already on, rather than easing in behind it. Four fifths of
        // --dur-quick, so it lands within 1px under 120ms of the pointer's
        // move even when the browser holds the event for a frame (measured
        // in docs/RULES.md, M1).
        "transition-[transform,width,height,opacity] duration-[calc(var(--dur-quick)*0.8)] ease-out",
        "data-[shown=false]:opacity-0 data-[instant]:transition-opacity",
        className,
      )}
    />
  );
}
