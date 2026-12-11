import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip";
import { cn } from "cn";
import * as React from "react";
import { Kbd } from "./kbd";
import { POPUP_CARD, POPUP_LAYER, POSITIONER } from "./popup";
import { TooltipProvider } from "./tooltip-provider";

// The kit's tooltip, on Base UI, in Ink: an inverted fg/bg chip that fades
// in. Base UI opens it on hover with a mouse and on keyboard focus, never on
// a finger's touch.

function Tooltip(props: TooltipPrimitive.Root.Props) {
  return <TooltipPrimitive.Root {...props} />;
}

function TooltipTrigger(props: TooltipPrimitive.Trigger.Props) {
  return <TooltipPrimitive.Trigger data-slot="tooltip-trigger" {...props} />;
}

function TooltipContent({
  className,
  ref,
  side,
  align,
  sideOffset = 6,
  alignOffset,
  collisionPadding = 8,
  collisionBoundary,
  card = false,
  children,
  ...props
}: TooltipPrimitive.Popup.Props &
  Pick<
    TooltipPrimitive.Positioner.Props,
    | "side"
    | "align"
    | "sideOffset"
    | "alignOffset"
    | "collisionPadding"
    | "collisionBoundary"
  > & {
    /** A tooltip with more to say (`WithTooltip`'s `card`): a popover's card. */
    card?: boolean;
  }) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Positioner
        side={side}
        align={align}
        sideOffset={sideOffset}
        alignOffset={alignOffset}
        collisionPadding={collisionPadding}
        collisionBoundary={collisionBoundary}
        {...POSITIONER}
        className={POPUP_LAYER}
      >
        <TooltipPrimitive.Popup
          ref={ref}
          data-slot="tooltip-content"
          // Base UI leaves a tooltip without a role; ours is a `tooltip` that
          // describes its trigger (WithTooltip), and screen readers read it.
          role="tooltip"
          // The chip, not a card: a shortcut's key is drawn for it (./kbd).
          data-chip={card ? undefined : ""}
          className={cn(
            card
              ? cn(POPUP_CARD, "w-72 max-w-(--available-width) p-3 text-xs")
              : cn(
                  "flex w-fit max-w-[min(var(--container-xs),var(--available-width))] items-center gap-1.5 rounded-xl bg-fg px-3 py-1.5 text-bg text-xs has-data-[slot=kbd]:pr-1.5",
                  // Ink on paper in light. In dark, paper on ink glared
                  // (a cream slab over the dark cards; the owner,
                  // 2026-12-07): it takes the raised surface the app's other
                  // popups use, with their keyline and shadow.
                  "dark:bg-raised dark:text-fg dark:shadow-pop dark:ring-1 dark:ring-keyline",
                ),
            // A fade in only (`--dur-quick`). No exit: a
            // closing tooltip would stay on screen over what comes next.
            "transition-opacity duration-(--dur-quick) ease-out data-starting-style:opacity-0 data-instant:transition-none",
            className,
          )}
          {...props}
        >
          {children}
        </TooltipPrimitive.Popup>
      </TooltipPrimitive.Positioner>
    </TooltipPrimitive.Portal>
  );
}

let quietUntil = 0;

/**
 * Keeps tooltips shut for a moment. Menus and popovers call it as they close:
 * they hand focus back to their trigger, and a tooltip opening on that focus
 * would cover what the person was looking at.
 */
function quietTooltips(ms = 400): void {
  quietUntil = performance.now() + ms;
}

// When a finger last came down. A tap focuses what it lands on, and a
// tooltip opening on that focus covered the tabs above a phone's search box
// and stayed while you typed (QA S11). Base UI already ignores a finger's
// hover; this ignores its focus.
let touchedAt = Number.NEGATIVE_INFINITY;
// When Tab was last pressed, if it was the last key or press at all. A text
// field opens its tooltip on focus only when the person tabbed to it: when
// the app puts the caret there ("Add a task", a shortcut, a form opening),
// the tooltip covered the heading above it until they typed (QA3).
let tabbedAt = Number.NEGATIVE_INFINITY;
let listening = false;
const TOUCH_FOCUS_MS = 1000;
const TAB_FOCUS_MS = 500;

function listenForInput(): void {
  if (listening || typeof document === "undefined") return;
  listening = true;
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (e.pointerType === "touch") touchedAt = performance.now();
      tabbedAt = Number.NEGATIVE_INFINITY;
    },
    { capture: true, passive: true },
  );
  document.addEventListener(
    "keydown",
    (e) => {
      tabbedAt = e.key === "Tab" ? performance.now() : Number.NEGATIVE_INFINITY;
    },
    { capture: true, passive: true },
  );
}

const NOT_TYPED = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);

/** A field you type into: a textarea, a text-like input, or editable text. */
function isTextEntry(el: EventTarget | null): boolean {
  if (el instanceof HTMLTextAreaElement) return true;
  if (el instanceof HTMLInputElement) return !NOT_TYPED.has(el.type);
  return el instanceof HTMLElement && el.isContentEditable;
}

/** Keys that type into a field: the tooltip's done once you're typing. */
function isTyping(e: React.KeyboardEvent): boolean {
  return (
    !e.metaKey &&
    !e.ctrlKey &&
    (e.key.length === 1 || e.key === "Backspace" || e.key === "Delete")
  );
}

type Side = "top" | "bottom" | "left" | "right";
type Align = "start" | "center" | "end";
/** Where a tooltip sits, and how wide it is there. */
interface Place {
  side: Side;
  align: Align;
  /** From its control: the usual 6px, or 2px to clear a neighbour. */
  offset?: number;
  /**
   * Along its side, from where `align` puts it (Base UI's `alignOffset`,
   * with `align: "start"`): slid clear of a column of controls.
   */
  shift?: number;
  width?: number;
}
interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Where a region's tooltip may sit, in the order it's tried. */
const PLACES: readonly { side: Side; align: Align }[] = [
  { side: "top", align: "center" },
  { side: "bottom", align: "center" },
  { side: "bottom", align: "start" },
  { side: "bottom", align: "end" },
  { side: "top", align: "start" },
  { side: "top", align: "end" },
  { side: "left", align: "center" },
  { side: "right", align: "center" },
  { side: "left", align: "start" },
  { side: "left", align: "end" },
  { side: "right", align: "start" },
  { side: "right", align: "end" },
];

/**
 * A tooltip's gap from its control, and the closer it comes to clear one:
 * Generate's course rows leave exactly a tooltip's height between one
 * row's chip and the next, so a row's Remove may have its tooltip touch it.
 */
const OFFSETS = [6, 2, 0] as const;
/** From the region's edge: a sidebar's 4px, so one fits over its first row. */
const PADDING = 4;
/** The narrowest a tooltip beside its control gets, wrapping its words. */
const MIN_BESIDE = 160;
/**
 * How far a tooltip may lie over a control it mustn't cover: half a pixel
 * of rounding, no more. Touching it is fine (the "Remove 0101" tooltip lay
 * 6px over "Switch to 0201"; review round 9).
 */
const OVERLAP = 0.5;

/**
 * A tooltip's height once narrowed to `width`: its lines rewrapped, 16px
 * each inside 12px of padding, with room for a word that won't split.
 */
function narrowedHeight(
  size: { width: number; height: number },
  width: number,
): number {
  if (width >= size.width) return size.height;
  const lines = Math.max(1, Math.round((size.height - 12) / 16));
  return 12 + Math.ceil(((size.width - 24) * lines * 1.15) / (width - 24)) * 16;
}

/**
 * Where a tooltip of `size` would land beside `trigger` on `side`, lined up
 * by `align` (and `shift`) and then slid into `region` as Base UI's
 * collision handling slides it; null when it doesn't fit on that side.
 */
export function tooltipBox(
  trigger: Box,
  size: { width: number; height: number },
  region: Box,
  { side, align, offset = OFFSETS[0], shift = 0, width: narrowed }: Place,
): Box | null {
  const clamp = (v: number, lo: number, hi: number) =>
    Math.max(lo, Math.min(v, hi));
  if (side === "top" || side === "bottom") {
    // Narrowed to clear a column of controls, it wraps its words.
    const w = Math.min(narrowed ?? size.width, size.width);
    const h = narrowedHeight(size, w);
    const top =
      side === "top" ? trigger.top - offset - h : trigger.bottom + offset;
    if (
      top < region.top + PADDING - 0.5 ||
      top + h > region.bottom - PADDING + 0.5
    )
      return null;
    const x =
      (align === "start"
        ? trigger.left
        : align === "end"
          ? trigger.right - w
          : (trigger.left + trigger.right - w) / 2) + shift;
    const left = clamp(x, region.left + PADDING, region.right - PADDING - w);
    return { left, top, right: left + w, bottom: top + h };
  }
  // Beside it, a tooltip narrower than its words wraps them into the room
  // there is (Base UI caps it at `--available-width`), down to a readable
  // width.
  const { width: w } = size;
  const room =
    side === "left"
      ? trigger.left - offset - (region.left + PADDING)
      : region.right - PADDING - (trigger.right + offset);
  if (room < Math.min(w, MIN_BESIDE)) return null;
  // 2px inside the room, so Base UI never finds it a hair too wide and flips it.
  const width = w <= room ? w : room - 2;
  const height = narrowedHeight(size, width);
  const left =
    side === "left" ? trigger.left - offset - width : trigger.right + offset;
  const y =
    align === "start"
      ? trigger.top
      : align === "end"
        ? trigger.bottom - height
        : (trigger.top + trigger.bottom - height) / 2;
  const top = clamp(
    y + shift,
    region.top + PADDING,
    region.bottom - PADDING - height,
  );
  return { left, top, right: left + width, bottom: top + height };
}

/** Whether `box` lies over `c`, by more than rounding. */
function covers(box: Box, c: Box): boolean {
  return (
    Math.min(box.right, c.right) - Math.max(box.left, c.left) > OVERLAP &&
    Math.min(box.bottom, c.bottom) - Math.max(box.top, c.top) > OVERLAP
  );
}

/**
 * Above or below its control, slid along to a gap in the controls there
 * and narrowed to fit it, still beside its control: an instructor's
 * "Reviews" tooltip, under its header, clear of the column of section
 * buttons on the right (review round 9).
 */
function slidPlaces(
  trigger: Box,
  size: { width: number; height: number },
  region: Box,
  controls: readonly Box[],
  sides: readonly Side[],
): Place[] {
  const out: Place[] = [];
  const lo = region.left + PADDING;
  const hi = region.right - PADDING;
  const mid = (trigger.left + trigger.right) / 2;
  for (const offset of OFFSETS)
    for (const side of sides) {
      let width = size.width;
      // Twice: narrowing it makes it taller, which can bring more controls
      // into its band.
      for (let pass = 0; pass < 2; pass++) {
        const h = narrowedHeight(size, width);
        const top =
          side === "top" ? trigger.top - offset - h : trigger.bottom + offset;
        const inBand = controls
          .filter(
            (c) => Math.min(top + h, c.bottom) - Math.max(top, c.top) > OVERLAP,
          )
          .map((c) => [c.left + OVERLAP, c.right - OVERLAP] as const)
          .sort((a, b) => a[0] - b[0]);
        // The gaps between them, nearest the control first.
        const gaps: [number, number][] = [];
        let from = lo;
        for (const [l, r] of inBand) {
          if (l > from) gaps.push([from, Math.min(l, hi)]);
          from = Math.max(from, r);
        }
        if (from < hi) gaps.push([from, hi]);
        const usable = gaps
          .filter(([l, r]) => r - l >= Math.min(size.width, MIN_BESIDE))
          .sort(
            (a, b) =>
              Math.abs((a[0] + a[1]) / 2 - mid) -
              Math.abs((b[0] + b[1]) / 2 - mid),
          );
        const gap = usable[0];
        if (!gap) break;
        width = Math.min(width, gap[1] - gap[0] - 1);
        const left = Math.max(
          gap[0],
          Math.min(mid - width / 2, gap[1] - width),
        );
        // Still beside its control, not off across the panel.
        if (left >= trigger.right || left + width <= trigger.left) break;
        out.push({
          side,
          align: "start",
          offset,
          shift: left - trigger.left,
          width,
        });
      }
    }
  return out;
}

/**
 * The first place, from the preferred one on, where a tooltip covers none of
 * `controls`; the one covering fewest when every place covers one. With an
 * `area` (the card its trigger is a part of), it may also sit just above or
 * below the whole of it, before it slides along its side or sits beside it.
 */
export function chooseTooltipPlace(
  trigger: Box,
  size: { width: number; height: number },
  region: Box,
  controls: readonly Box[],
  preferred?: { side?: Side; align?: Align },
  area?: Box,
): Place | null {
  const first = preferred?.side
    ? [{ side: preferred.side, align: preferred.align ?? "center" }]
    : [];
  let best: Place | null = null;
  let fewest = Number.POSITIVE_INFINITY;
  const at = (offset: number) =>
    [...first, ...PLACES].map((p) => ({ ...p, offset }));
  const beside = (p: Place) => p.side === "left" || p.side === "right";
  const vertical: Side[] =
    preferred?.side === "bottom" ? ["bottom", "top"] : ["top", "bottom"];
  const places: Place[] = [
    // Beside it first, when that's where it's asked to go (a row's button).
    ...OFFSETS.flatMap((o) =>
      first.filter(beside).map((p) => ({ ...p, offset: o })),
    ),
    ...OFFSETS.flatMap((o) => at(o).filter((p) => !beside(p))),
    // Clear of the whole card: below it first, then above it.
    ...(area
      ? (["bottom", "top"] as const).flatMap((side) =>
          (["center", "start", "end"] as const).map((align) => ({
            side,
            align,
            offset:
              OFFSETS[0] +
              (side === "bottom"
                ? area.bottom - trigger.bottom
                : trigger.top - area.top),
          })),
        )
      : []),
    ...slidPlaces(trigger, size, region, controls, vertical),
    ...OFFSETS.flatMap((o) => at(o).filter(beside)),
  ];
  for (const place of places) {
    const box = tooltipBox(trigger, size, region, place);
    if (!box) continue;
    const covered = controls.filter((c) => covers(box, c)).length;
    // Its width, so a narrowed one is that narrow.
    const found = { ...place, width: box.right - box.left };
    if (covered === 0) return found;
    if (covered < fewest) {
      fewest = covered;
      best = found;
    }
  }
  return best;
}

const CONTROLS =
  "button, a[href], input, select, textarea, [role=button], [role=tab], [role=link], [role=checkbox], [role=radio], [role=switch]";

/**
 * The region a trigger's tooltip stays in (docs/RULES.md, K3): the sidebar
 * it sits in. Its resize handle is the sidebar's edge, not its content: its
 * tooltip sits over the canvas as before.
 */
function regionOf(trigger: Element): HTMLElement | null {
  if (trigger.closest("[role=separator]")) return null;
  return trigger.closest<HTMLElement>("aside");
}

/**
 * What a tooltip mustn't cover: the region's controls on screen but its
 * trigger, and what its trigger acts on (`aria-controls`: the description
 * "More about this course" opens). Its own row's controls count too (the
 * "Remove 0101" tooltip lay over its row's bell; review round 9), all but
 * one that is the row (a control as big as half its row): a row is one
 * target, and its own tooltip may lie over the rest of it.
 */
function controlBoxes(
  region: HTMLElement,
  trigger: Element,
  popup: Element,
): Box[] {
  const out: Box[] = [];
  const row = trigger.closest("li, [data-glide-item]");
  const rowBox = row?.getBoundingClientRect();
  const rowArea = rowBox ? rowBox.width * rowBox.height : 0;
  // The tooltip's own layer, where Base UI first put it: unseen, but its
  // positioner still answers a hit test, and the controls under it (the
  // course's Remove and Bookmark, under the facts' tooltips) went uncounted
  // (review round 8).
  const layer = popup.closest("[data-floating]") ?? popup;
  for (const c of region.querySelectorAll<HTMLElement>(CONTROLS)) {
    if (c.contains(trigger) || trigger.contains(c)) continue;
    const b = c.getBoundingClientRect();
    if (b.width === 0 || b.height === 0) continue;
    if (row?.contains(c) && b.width * b.height >= rowArea / 2) continue;
    const hit = document
      .elementsFromPoint(b.left + b.width / 2, b.top + b.height / 2)
      .find((e) => !layer.contains(e));
    // Scrolled out of its panel or under a sticky bar: not there to cover.
    if (!hit || !(c.contains(hit) || hit.contains(c))) continue;
    out.push(b);
  }
  const r = region.getBoundingClientRect();
  for (const id of (trigger.getAttribute("aria-controls") ?? "").split(/\s+/)) {
    const b = id ? document.getElementById(id)?.getBoundingClientRect() : null;
    if (!b || b.width === 0 || b.height === 0) continue;
    // Its part on screen.
    const top = Math.max(b.top, r.top);
    const bottom = Math.min(b.bottom, r.bottom);
    if (bottom > top) out.push({ left: b.left, top, right: b.right, bottom });
  }
  return out;
}

/**
 * The one way to give a control a tooltip. Every interactive element gets one
 * (CLAUDE.md), and if it has a shortcut, `shortcut` shows it.
 */
function WithTooltip({
  label,
  shortcut,
  side,
  placement,
  card,
  hover = true,
  disabled = false,
  children,
}: {
  label: React.ReactNode;
  shortcut?: string;
  /**
   * false for a control whose own visible words already say what it is (a
   * labeled rail tab): its tooltip opens for the keyboard only, so it never
   * lands over the content the pointer is passing on its way to.
   */
  hover?: boolean;
  side?: TooltipPrimitive.Positioner.Props["side"];
  /**
   * Where it sits beyond its side, for a tooltip that must stay inside a
   * region (a sidebar row's, under the row and within the sidebar).
   */
  /**
   * Nothing to say for now: the trigger stays in place, so its control
   * never remounts as a tooltip comes and goes (focus, a found node), and
   * nothing opens.
   */
  disabled?: boolean;
  placement?: Pick<
    TooltipPrimitive.Positioner.Props,
    "align" | "sideOffset" | "collisionBoundary" | "collisionPadding"
  >;
  /**
   * More than words: a chart or a few numbers under the label, in a
   * popover's card. A finger opens it by pressing and holding the control.
   */
  card?: React.ReactNode;
  children: React.ReactElement;
}) {
  const [open, setOpen] = React.useState(false);
  const id = React.useId();
  React.useEffect(listenForInput, []);
  const triggerRef = React.useRef<HTMLElement>(null);
  const popupRef = React.useRef<HTMLDivElement>(null);
  // In a region (the sidebar), a tooltip stays inside it and sits where it
  // covers none of its controls (docs/RULES.md, K3): Base UI places it
  // first, unseen, then it moves to the first place that covers nothing.
  // The "Offered" fact's sat over the course's Remove and Bookmark and ran
  // over the rail (review round 7).
  const [region, setRegion] = React.useState<HTMLElement | null>(null);
  const [place, setPlace] = React.useState<Place | null>(null);
  const placing = open && region !== null && place === null;
  // Where it goes first, unless that covers something: a card under its
  // control, where a list or a panel has room, rather than over the bar above.
  const preferred: Side =
    side === "bottom" || side === "left" || side === "right"
      ? side
      : side === "top" || card === undefined
        ? "top"
        : "bottom";
  React.useEffect(() => {
    if (!placing || !region) return;
    let frame = 0;
    let frames = 0;
    const choose = () => {
      const trigger = triggerRef.current;
      const popup = popupRef.current;
      if (!trigger || !popup) return;
      // Its size once Base UI has placed it once: until then its width has
      // no cap (`--available-width`) and its words sit on one long line.
      if (
        !getComputedStyle(popup).getPropertyValue("--available-width") &&
        ++frames < 10
      ) {
        frame = requestAnimationFrame(choose);
        return;
      }
      const t = trigger.getBoundingClientRect();
      const p = popup.getBoundingClientRect();
      const r = region.getBoundingClientRect();
      setPlace(
        (p.width > 0 &&
          chooseTooltipPlace(
            t,
            { width: p.width, height: p.height },
            r,
            controlBoxes(region, trigger, popup),
            { side: preferred, align: placement?.align },
            trigger.closest("[data-tooltip-area]")?.getBoundingClientRect(),
          )) || { side: preferred, align: placement?.align ?? "center" },
      );
    };
    frame = requestAnimationFrame(choose);
    return () => cancelAnimationFrame(frame);
  }, [placing, region, preferred, placement?.align]);
  const hold = useLongPress(card ? () => setOpen(true) : null);
  return (
    <Tooltip
      disabled={disabled}
      open={disabled ? false : open}
      onOpenChange={(next, details) => {
        // Esc closes the tooltip and still reaches the page: a field or a
        // list that closes on Esc shouldn't need a second press.
        if (details.reason === "escape-key") details.allowPropagation();
        if (next) {
          if (!hover && details.reason === "trigger-hover") return;
          const now = performance.now();
          if (now < quietUntil) return;
          if (now - touchedAt < TOUCH_FOCUS_MS) return;
          // A text field the app focused, rather than one tabbed to.
          if (
            details.reason === "trigger-focus" &&
            isTextEntry(details.event.target) &&
            now - tabbedAt > TAB_FOCUS_MS
          )
            return;
        }
        if (next) {
          const trigger = triggerRef.current;
          setRegion(trigger ? regionOf(trigger) : null);
          setPlace(null);
        }
        setOpen(next);
      }}
    >
      {/* `data-tooltip`: its words, when they're words, so
          e2e/tooltips.spec.ts can find an icon without one and a tooltip
          that only repeats its control's own words (docs/RULES.md, K3).
          `data-shortcut`: holding ⌘ draws it over the control
          (~/features/keys/key-badges). */}
      <TooltipTrigger
        data-tooltip={
          disabled ? undefined : typeof label === "string" ? label : ""
        }
        data-shortcut={shortcut || undefined}
        // Its words describe the control while they show.
        aria-describedby={open ? id : undefined}
        onKeyDown={(e) => {
          if (isTyping(e)) setOpen(false);
        }}
        {...hold}
        // Whatever the trigger renders (a button, a link, a row), it's the
        // element the tooltip places itself against.
        ref={(el: HTMLElement | null) => {
          triggerRef.current = el;
        }}
        render={children}
      />
      <TooltipContent
        id={id}
        ref={popupRef}
        // A card is tall: under its control, where a list or a panel has
        // room, rather than over the bar above.
        side={side ?? (card === undefined ? undefined : "bottom")}
        {...placement}
        {...(region
          ? {
              side: place?.side ?? preferred,
              align: place?.align ?? placement?.align,
              collisionBoundary: region,
              sideOffset: place?.offset ?? OFFSETS[0],
              alignOffset: place?.shift ?? 0,
              // A little inside the edges it was chosen for, so Base UI
              // never flips it over a hair it reckons differently.
              collisionPadding: PADDING - 2,
            }
          : {})}
        // Unseen while it finds its place, so it never shows where it won't stay.
        className={placing ? "invisible" : undefined}
        // Narrowed beside its control: at that width before Base UI checks
        // it fits there, or it flips back over its neighbours.
        style={place?.width ? { maxWidth: place.width } : undefined}
        card={card !== undefined}
      >
        {card === undefined ? (
          <>
            {label}
            {shortcut ? <Kbd>{shortcut}</Kbd> : null}
          </>
        ) : (
          <>
            <p className="flex items-center gap-1.5">
              <span>{label}</span>
              {shortcut ? <Kbd>{shortcut}</Kbd> : null}
            </p>
            {card}
          </>
        )}
      </TooltipContent>
    </Tooltip>
  );
}

const HOLD_MS = 450;
/** A finger that moves this far is scrolling, not holding. */
const HOLD_SLOP_PX = 10;

/**
 * Press and hold with a finger: `onHold` after a moment, and the tap that
 * lifting would make doesn't count, so holding a chip shows its card
 * without toggling it. Null for no hold (and no handlers).
 */
function useLongPress(onHold: (() => void) | null) {
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = React.useRef<{ x: number; y: number } | null>(null);
  const held = React.useRef(false);
  const cancel = React.useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    start.current = null;
  }, []);
  React.useEffect(() => cancel, [cancel]);
  if (!onHold) return {};
  return {
    onPointerDown: (e: React.PointerEvent) => {
      held.current = false;
      if (e.pointerType !== "touch") return;
      start.current = { x: e.clientX, y: e.clientY };
      timer.current = setTimeout(() => {
        timer.current = null;
        held.current = true;
        onHold();
      }, HOLD_MS);
    },
    onPointerMove: (e: React.PointerEvent) => {
      const from = start.current;
      if (
        from &&
        Math.hypot(e.clientX - from.x, e.clientY - from.y) > HOLD_SLOP_PX
      )
        cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    // iOS and Android offer their own press-and-hold menu otherwise.
    onContextMenu: (e: React.MouseEvent) => {
      if (start.current || held.current) e.preventDefault();
    },
    onClickCapture: (e: React.MouseEvent) => {
      if (!held.current) return;
      held.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}

export {
  quietTooltips,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  WithTooltip,
};
