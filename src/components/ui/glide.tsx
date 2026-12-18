import { cn } from "cn";
import { type RefCallback, useCallback, useRef } from "react";
import {
  GLIDE_GAP,
  glideFrom,
  glideMove,
  glideStep,
  nearBox,
} from "~/core/glide";
import { DUR_MS, durationToken, easeToken, reducedMotion } from "./motion";
import { hovers, pointerMoved } from "./pointer";

// The hover of every list (docs/RULES.md §8, §10): one soft fill per group.
// It appears under the pointer at once, slides between neighbours, and goes
// the moment the pointer isn't on an item. However fast the pointer moves,
// the fill is never more than one item behind it (~/core/glide `glideFrom`).
// A touch never draws it, and Reduce Motion turns the slide into a jump.
//
// The group is its parent element, which takes `GLIDE_GROUP` (`relative
// isolate`); the fill sits under its items (z -1), so their labels paint
// above it. Items inside a group have no hover fill of their own (styles.css
// turns it off).
//
// The keyboard drives it too: focus that moves by arrow keys, and an item
// highlighted without focus (a menu's or a listbox's active option). And the
// arrow keys move focus: every group is a roving list, item to item, Home
// and End to its ends, skipping what's disabled or unseen. An item that
// isn't focusable itself (a course's row) is reached at its main control.
// Lists that move by arrow keys already (a menu, a listbox, a radio group,
// a field) keep their own.

/** The group's own classes, beside its layout. */
export const GLIDE_GROUP = "relative isolate";

/**
 * What the fill goes to by default: the group's buttons, links, menu and
 * select items, and anything marked `data-glide-item` (a `ListRow`).
 */
const ITEMS =
  "button:not(:disabled), a[href], [role^='menuitem']:not([data-disabled]), [role='option']:not([data-disabled]), [data-glide-item]";

/**
 * An item that wears the hover's own fill as its selected look. The gliding
 * fill, once it's on one, steps aside (`data-resting`), so the two never
 * stack into a darker one; it's back the moment it moves on. Not one that's
 * only `previewed`: styles.css leaves that look to the glide, so stepping
 * aside there would leave the row with no fill at all.
 */
const SAME_AS_FILL = [
  ".bg-hover-weak:not([data-state='previewed'])",
  // An open one wears it too: a submenu's parent.
  "[aria-expanded='true'][class*=':bg-hover-weak']",
].join();

/**
 * How long a slide takes: `--dur-glide`, here for the timers that wait for
 * it. Its curve is the `ease-out` token's: most of the way in two frames.
 */
export const SLIDE_MS = DUR_MS["--dur-glide"];

/**
 * An item lit without focus: a menu's active one, or the row a search
 * field's Enter picks. Nothing but the fill marks it (styles.css), so the
 * fill is there whenever the pointer isn't on another.
 */
const PREVIEWED = "[data-state='previewed']";
const LIT = `[data-highlighted], ${PREVIEWED}`;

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

/** What opens a menu or a select's list, which ↑ and ↓ open too. */
const POPUP_BUTTON =
  "button:is([aria-haspopup='menu'], [aria-haspopup='listbox'])";

/** Whether `el` is drawn: not `display: none`, nor `visibility: hidden`. */
const seen = (el: Element) =>
  typeof el.checkVisibility === "function"
    ? el.checkVisibility({ visibilityProperty: true })
    : true;

/**
 * Where focus lands on `item`: the item, when it takes focus; else its
 * main control, the one that covers it (`row-cover`) or the largest, not the
 * color dot or the ⋯ beside it.
 */
function focusTarget(item: Element): HTMLElement | null {
  if (item.matches(FOCUSABLE)) return item instanceof HTMLElement ? item : null;
  const cover = item.querySelector<HTMLElement>(".row-cover");
  if (cover && seen(cover)) return cover;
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
  group: kind = "parent",
  className,
}: {
  items?: string;
  deep?: boolean;
  /** Its group: its parent, or, in a `ul`, the list its `li` is in (`RowList`). */
  group?: "parent" | "list";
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
      const group =
        kind === "list"
          ? fill?.parentElement?.parentElement
          : fill?.parentElement;
      if (!group) return;
      group.dataset.glide = "";
      if (deep) group.dataset.glideDeep = "";
      let pointerIn = false;
      let shown: Element | null = null;
      let sliding: Animation | undefined;

      // An item that grows, or moves as the list around it does, takes the
      // fill with it; one that's gone takes the fill away. Observing an item
      // reports it once at the start, which mustn't cut short its slide.
      let placed = "";
      const follow =
        typeof ResizeObserver === "undefined"
          ? null
          : new ResizeObserver(() => {
              if (!shown) return;
              if (!shown.isConnected) hide();
              else if (rect(shown) !== placed) place(shown, false);
            });
      follow?.observe(group);
      const rect = (item: Element) => {
        const box = item.getBoundingClientRect();
        const home = group.getBoundingClientRect();
        return `${box.left - home.left},${box.top - home.top},${box.width},${box.height}`;
      };

      // On an item that wears the fill's own look, the fill rests once its
      // slide, or the item's own change (a tab just clicked), is done.
      let resting = 0;
      const rest = (wait: number) => {
        window.clearTimeout(resting);
        const set = () => {
          const fill = fillRef.current;
          if (!fill) return;
          if (shown?.matches(SAME_AS_FILL)) fill.dataset.resting = "";
          else delete fill.dataset.resting;
        };
        if (wait === 0) set();
        else resting = window.setTimeout(set, wait);
      };
      const selection =
        typeof MutationObserver === "undefined"
          ? null
          : new MutationObserver(() => rest(SLIDE_MS));

      const hide = () => {
        const fill = fillRef.current;
        if (shown) follow?.unobserve(shown);
        shown = null;
        selection?.disconnect();
        window.clearTimeout(resting);
        if (!fill) return;
        fill.dataset.shown = "false";
        delete fill.dataset.resting;
        sliding?.finish();
      };
      /** Puts the fill over `item`: in a slide from where it is, or at once. */
      const place = (item: Element, slide: boolean) => {
        const fill = fillRef.current;
        if (!fill) return;
        const box = item.getBoundingClientRect();
        const home = group.getBoundingClientRect();
        // Where the fill is drawn now, part way through a slide or not.
        const now = fill.getBoundingClientRect();
        sliding?.finish();
        const inGroup = (at: DOMRect) => ({
          x: at.left - home.left + group.scrollLeft,
          y: at.top - home.top + group.scrollTop,
          width: at.width,
          height: at.height,
        });
        const to = inGroup(box);
        // Inside a scroller's client box: a fill wider than its content
        // would give it a sideways scrollbar of its own. A group that isn't
        // one lets its rows reach past it (Home's, 8px each side), and the
        // fill is as wide as they are.
        if (
          group.clientWidth > 0 &&
          getComputedStyle(group).overflowX !== "visible"
        )
          to.width = Math.max(
            0,
            Math.min(
              to.width,
              group.scrollWidth - to.x,
              group.clientWidth + group.scrollLeft - to.x,
            ),
          );
        const boxStyle = (at: typeof to) => ({
          transform: `translate(${at.x}px, ${at.y}px)`,
          width: `${at.width}px`,
          height: `${at.height}px`,
        });
        Object.assign(fill.style, boxStyle(to));
        fill.style.borderRadius = getComputedStyle(item).borderRadius;
        placed = rect(item);
        if (slide && fill.animate && !reducedMotion())
          sliding = fill.animate(
            [boxStyle(glideFrom(inGroup(now), to)), boxStyle(to)],
            {
              duration: durationToken(fill, "--dur-glide"),
              easing: easeToken(fill, "--ease-out"),
            },
          );
      };
      const show = (item: Element) => {
        const fill = fillRef.current;
        if (!fill || item === shown) return;
        const from = shown;
        place(item, from !== null);
        fill.dataset.shown = "true";
        delete fill.dataset.resting;
        if (from) follow?.unobserve(from);
        follow?.observe(item);
        shown = item;
        rest(from ? SLIDE_MS : 0);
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
        // Nor is a control in a row that isn't one (a group's label).
        const skipped = item.closest("[data-glide-skip]");
        if (skipped && group.contains(skipped)) return null;
        return item;
      };

      const litItem = (lit = LIT): Element | null => {
        for (const el of group.querySelectorAll(lit)) {
          const item = itemOf(el);
          if (item) return item;
        }
        return null;
      };
      /** The pointer, or focus, has let go: back to the lit item, or gone. */
      const letGo = () => {
        const item = litItem();
        if (item) show(item);
        else hide();
      };

      const onMove = (e: PointerEvent) => {
        if (!hovers(e)) return;
        pointerIn = true;
        const target = e.target;
        if (!(target instanceof Element)) return;
        // Rows drawn or scrolled under a pointer at rest don't take the fill
        // from a list with a previewed row: only the pointer moving does.
        // Until then it stays where it is, on that row or not, so a slide
        // starts where the fill was seen.
        const previewed = pointerMoved(e) ? null : litItem(PREVIEWED);
        if (previewed) {
          if (!shown) show(previewed);
          return;
        }
        const item = itemOf(target);
        if (item) show(item);
        // In the gap beside the item it's on, it waits for the next one.
        else if (
          !shown ||
          nested(target) ||
          !nearBox(
            e.clientX,
            e.clientY,
            shown.getBoundingClientRect(),
            GLIDE_GAP,
          )
        )
          letGo();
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
        else letGo();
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
      const onKeyDown = (e: KeyboardEvent) => rove(e);
      // But ↑ and ↓ on a button that opens a list of its own inside a row
      // (its ⋯, Generate's "Required") are this list's, before the button
      // takes them to open it: in a list they move, and Enter opens.
      const onRowPopupKey = (e: KeyboardEvent) => {
        if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
        if (!(e.target instanceof Element)) return;
        if (!e.target.matches(POPUP_BUTTON)) return;
        if (!e.target.parentElement?.closest("[data-glide-item]")) return;
        rove(e);
        if (e.defaultPrevented) e.stopPropagation();
      };
      const rove = (e: KeyboardEvent) => {
        if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.shiftKey) return;
        const move = glideMove(e.key);
        const target = e.target;
        if (!move || !(target instanceof Element)) return;
        // A list inside this one (a menu's submenu) moves itself.
        if (target.closest("[data-glide]") !== group) return;
        const own = target.matches(POPUP_BUTTON)
          ? target.parentElement
          : target;
        if (own?.closest(OWN_ARROWS)) return;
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
        letGo();
      };

      // An item highlighted without focus moving (a menu's active item, a
      // listbox's option under the arrow keys) takes the fill.
      const HIGHLIGHT =
        "[data-highlighted], [aria-selected='true'], [data-state='previewed']";
      // One lit as the list is drawn: a search's first match.
      let lit = litItem();
      if (lit) show(lit);
      const highlights =
        typeof MutationObserver === "undefined"
          ? null
          : new MutationObserver((records) => {
              // New rows under the same words: their first one is already
              // lit, so no attribute of it changes. Rows put in another
              // order resize nothing, and take the fill with them.
              if (records.some((r) => r.type === "childList")) {
                if (!shown?.isConnected) letGo();
                else if (rect(shown) !== placed) place(shown, false);
              }
              const was = lit;
              lit = litItem();
              // The element that just lit, not one lit all along (a
              // selected tab's `aria-selected`), nor one whose attribute was
              // only set again to what it was (a select re-rendering its
              // chosen option). A highlight (`data-highlighted`, a preview)
              // outranks a selection.
              const justLit = (attr: string) => {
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
                justLit("data-highlighted") ??
                justLit("data-state") ??
                justLit("aria-selected");
              if (el) {
                const item = itemOf(el);
                if (item) show(item);
                return;
              }
              // Another row is the lit one with no attribute of its own
              // changing: it was drawn lit, or it's the one left.
              if (lit && lit !== was) {
                show(lit);
                return;
              }
              if (records.every((r) => r.type === "childList")) return;
              // The highlight went out, and no pointer or focus holds the
              // fill: it goes too.
              if (
                !pointerIn &&
                shown &&
                !shown.matches(LIT) &&
                !group.querySelector(":focus-visible")
              )
                hide();
            });
      highlights?.observe(group, {
        subtree: true,
        childList: true,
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
      group.addEventListener("keydown", onRowPopupKey, true);
      window.addEventListener("keydown", onKeyDown);
      cleanup.current = () => {
        group.removeEventListener("keydown", onRowPopupKey, true);
        window.removeEventListener("keydown", onKeyDown);
        follow?.disconnect();
        highlights?.disconnect();
        selection?.disconnect();
        window.clearTimeout(resting);
        delete group.dataset.glide;
        delete group.dataset.glideDeep;
        group.removeEventListener("pointermove", onMove);
        group.removeEventListener("pointerover", onMove);
        group.removeEventListener("pointerleave", onLeave);
        group.removeEventListener("focusin", onFocusIn);
        group.removeEventListener("focusout", onFocusOut);
      };
    },
    [items, deep, kind],
  );

  return (
    <span
      ref={ref}
      aria-hidden="true"
      data-glide-fill=""
      data-shown="false"
      className={cn(
        "-z-10 pointer-events-none absolute top-0 left-0 bg-hover-weak",
        // Nothing of it fades: it's there the frame the pointer is.
        "data-[resting]:opacity-0 data-[shown=false]:opacity-0",
        className,
      )}
    />
  );
}
