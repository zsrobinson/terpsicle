import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip";
import { useRender } from "@base-ui/react/use-render";
import { cn } from "cn";
import * as React from "react";
import { flushSync } from "react-dom";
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
  return <TooltipPrimitive.Trigger {...props} />;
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
  anchor,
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
    | "anchor"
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
        anchor={anchor}
        {...POSITIONER}
        // A chip's words take no pointer: opened beside the pointer, it would
        // cover the way to the next row. A card can hold controls; it keeps
        // them.
        className={cn(POPUP_LAYER, !card && "pointer-events-none")}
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
                  "flex w-fit max-w-[min(var(--container-xs),var(--available-width))] items-center gap-1.5 rounded-md bg-fg px-2 py-1 text-bg text-xs has-data-[slot=kbd]:pr-1",
                  // Lines of even length where it wraps: never one word alone
                  // on the last.
                  "text-balance",
                  // Ink on paper in light. In dark, that would be a glaring
                  // cream slab, so it takes the raised surface the app's other
                  // popups use.
                  "dark:bg-popover dark:text-fg dark:shadow-pop dark:ring-1 dark:ring-hairline",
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
// Where the pointer last was, and where it was as the quiet moment began.
let pointerAt: { x: number; y: number } | null = null;
let quietAt: { x: number; y: number } | null = null;

/**
 * Keeps tooltips shut for a moment. Menus and popovers call it as they close:
 * they hand focus back to their trigger, and a tooltip would open on that
 * focus.
 */
function quietTooltips(ms = 400): void {
  quietUntil = performance.now() + ms;
  quietAt = pointerAt;
}

/**
 * Whether the pointer has moved since the quiet moment began. A popup that
 * closes under a pointer at rest uncovers its trigger, and the browser reports
 * that as the pointer coming in.
 */
function movedSinceQuiet(event: Event): boolean {
  if (!(event instanceof MouseEvent)) return false;
  return (
    quietAt === null ||
    event.clientX !== quietAt.x ||
    event.clientY !== quietAt.y
  );
}

// When a finger last came down. A tap focuses what it lands on, and a tooltip
// opening on that focus would stay while you type. Base UI already ignores a
// finger's hover; this ignores its focus.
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
  document.addEventListener(
    "pointermove",
    (e) => {
      pointerAt = { x: e.clientX, y: e.clientY };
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
  width?: number;
}
interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * A tooltip's gap from its trigger: 6px on whichever side keeps it clear; 2px
 * only where no side is clear at 6px (Generate's course rows leave exactly a
 * tooltip's height between one row's chip and the next). It never touches its
 * trigger. A row's one control is placed beside its whole row (`anchorOf`).
 */
const OFFSETS = [6, 2] as const;
/** From the region's edge: a sidebar's 4px, so one fits over its first row. */
const PADDING = 4;
/** The narrowest a tooltip beside its control gets, wrapping its words. */
const MIN_BESIDE = 160;
/**
 * How far a tooltip may lie over a control it mustn't cover: half a pixel of
 * rounding, no more. Touching it is fine.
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
 * Where a tooltip of `size` would land beside `trigger` on `side`, centred on
 * it (or lined up by `align`) and then slid into `region` as Base UI's
 * collision handling does; null when it doesn't fit on that side.
 */
export function tooltipBox(
  trigger: Box,
  size: { width: number; height: number },
  region: Box,
  { side, align, offset = OFFSETS[0] }: Place,
): Box | null {
  const clamp = (v: number, lo: number, hi: number) =>
    Math.max(lo, Math.min(v, hi));
  if (side === "top" || side === "bottom") {
    const { width: w, height: h } = size;
    const top =
      side === "top" ? trigger.top - offset - h : trigger.bottom + offset;
    if (
      top < region.top + PADDING - 0.5 ||
      top + h > region.bottom - PADDING + 0.5
    )
      return null;
    const x =
      align === "start"
        ? trigger.left
        : align === "end"
          ? trigger.right - w
          : (trigger.left + trigger.right - w) / 2;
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
  const top = clamp(y, region.top + PADDING, region.bottom - PADDING - height);
  return { left, top, right: left + width, bottom: top + height };
}

/** How much of `box` lies over `c`: 0 when it only touches it. */
function overlap(box: Box, c: Box): number {
  const x = Math.min(box.right, c.right) - Math.max(box.left, c.left);
  const y = Math.min(box.bottom, c.bottom) - Math.max(box.top, c.top);
  return x > OVERLAP && y > OVERLAP ? x * y : 0;
}

/**
 * The first place, from the preferred side on, where a tooltip covers none of
 * `keep` (the controls and labels around its trigger); the one covering fewest,
 * then least of them, when every place covers one. Every place is on one of its
 * trigger's four sides and centred on it, moved only as far as the region's
 * edge makes it, never slid along its side to a gap, where it would point at a
 * neighbour.
 */
export function chooseTooltipPlace(
  trigger: Box,
  size: { width: number; height: number },
  region: Box,
  keep: readonly Box[],
  preferred?: { side?: Side },
  rows: readonly Box[] = [],
): Place | null {
  const beside = (s: Side) => s === "left" || s === "right";
  const pref = preferred?.side;
  const vertical: Side[] =
    pref === "bottom" ? ["bottom", "top"] : ["top", "bottom"];
  const sideways: Side[] =
    pref === "right" ? ["right", "left"] : ["left", "right"];
  const order: Side[] =
    pref && beside(pref)
      ? [...sideways, ...vertical]
      : [...vertical, ...sideways];
  // Every side at 6px, then every side at 2px: a closer gap only where no side
  // keeps 6px.
  const tiers: Place[][] = OFFSETS.map((offset) => [
    ...order
      .filter((s) => !beside(s) || (pref !== undefined && beside(pref)))
      .map((side) => ({ side, align: "center" as const, offset })),
    // Clear of the whole card: below it first, then above it.
    ...(pref && beside(pref)
      ? []
      : sideways.map((side) => ({ side, align: "center" as const, offset }))),
  ]);
  let best: Place | null = null;
  let fewest = Number.POSITIVE_INFINITY;
  let least = Number.POSITIVE_INFINITY;
  for (const places of tiers) {
    // Clear of every control but over another row of its list: second best
    // at this gap, before any closer one.
    let clearOfControls: Place | null = null;
    for (const place of places) {
      const box = tooltipBox(trigger, size, region, place);
      if (!box) continue;
      const over = keep.map((c) => overlap(box, c)).filter((a) => a > 0);
      // Its width, so a narrowed one is that narrow.
      const found = { ...place, width: box.right - box.left };
      if (over.length === 0) {
        if (!rows.some((r) => overlap(box, r) > 0)) return found;
        clearOfControls ??= found;
        continue;
      }
      const area = over.reduce((a, b) => a + b, 0);
      if (over.length < fewest || (over.length === fewest && area < least)) {
        fewest = over.length;
        least = area;
        best = found;
      }
    }
    if (clearOfControls) return clearOfControls;
  }
  // Nowhere is clear at its full width: beside its trigger, its words
  // wrapped into the room before the nearest control on that side (a section
  // row's check and bell, across from the row's own copy button).
  // A line taller than its trigger either way, as a wrapped one is.
  const reach = 16;
  const level = keep.filter(
    (c) => c.top < trigger.bottom + reach && c.bottom > trigger.top - reach,
  );
  for (const side of sideways) {
    // Field by field: a DOMRect's are getters, which a spread leaves behind.
    const { left, top, right, bottom } = region;
    const room = { left, top, right, bottom };
    for (const c of level) {
      if (side === "left" && c.right <= trigger.left)
        room.left = Math.max(room.left, c.right);
      if (side === "right" && c.left >= trigger.right)
        room.right = Math.min(room.right, c.left);
    }
    const place = { side, align: "center", offset: OFFSETS[0] } as const;
    const box = tooltipBox(trigger, size, room, place);
    if (box && !keep.some((c) => overlap(box, c) > 0))
      return { ...place, width: box.right - box.left };
  }
  return best;
}

const CONTROLS =
  "button, a[href], input, select, textarea, [role=button], [role=tab], [role=link], [role=checkbox], [role=radio], [role=switch]";
/**
 * A control's name where it's written beside it: a form's label, or a field's
 * (`data-label`: Travel's "Extra time per trip").
 */
const LABELS = "label, legend, [data-label]";

/**
 * The region a trigger's tooltip stays in (docs/RULES.md): the sidebar it sits
 * in. Its resize handle is the sidebar's edge, not its content: that tooltip
 * sits over the canvas.
 */
function regionOf(trigger: Element): HTMLElement | null {
  if (trigger.closest("[role=separator]")) return null;
  return trigger.closest<HTMLElement>("aside");
}

/** Where an element's words are: a label's box often runs the row's width. */
function wordsBox(el: Element): Box | null {
  const range = document.createRange();
  range.selectNodeContents(el);
  const b = range.getBoundingClientRect();
  return b.width > 0 && b.height > 0 ? b : null;
}

/**
 * The row a trigger is in, when it's in a list: its list item, a grid row, a
 * gliding list's item, or the trigger itself where it's a list's child.
 */
function rowOf(trigger: Element): Element | null {
  return (
    trigger.closest("li, [role=row], [role=listitem], [data-glide-item]") ??
    (trigger.parentElement?.matches("dl, ul, ol, [role=list]") ? trigger : null)
  );
}

/** The boxes of the other rows in a trigger's list, on screen. */
function siblingRows(trigger: Element): Box[] {
  const row = rowOf(trigger);
  const list = row?.parentElement;
  if (!row || !list) return [];
  return [...list.children]
    .filter((c) => c !== row)
    .map((c) => c.getBoundingClientRect())
    .filter((b) => b.width > 0 && b.height > 0);
}

/**
 * What a tooltip mustn't cover: the region's controls and labels on screen but
 * its trigger (and its own label), and what its trigger acts on
 * (`aria-controls`). Its own row's controls count too, all but one that is the
 * row (a control as big as half its row): a row is one target, and its own
 * tooltip may lie over the rest of it.
 */
function keepBoxes(
  region: HTMLElement,
  trigger: Element,
  popup: Element,
): Box[] {
  const out: Box[] = [];
  const row = trigger.closest("li, [data-glide-item]");
  const rowBox = row?.getBoundingClientRect();
  const rowArea = rowBox ? rowBox.width * rowBox.height : 0;
  // The tooltip's own layer, where Base UI first put it: unseen, but its
  // positioner still answers a hit test, so the controls under it would go
  // uncounted.
  const layer = popup.closest("[data-floating]") ?? popup;
  const onScreen = (c: Element, b: Box) => {
    const hit = document
      .elementsFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2)
      .find((e) => !layer.contains(e));
    // Scrolled out of its panel or under a sticky bar: not there to cover.
    return hit !== undefined && (c.contains(hit) || hit.contains(c));
  };
  // A label naming its trigger ("Days off" beside its menu) is a part of
  // it, as its own row is: its tooltip may lie over it. Another control's
  // label is a neighbour.
  const own = (c: Element) =>
    c.contains(trigger) ||
    trigger.contains(c) ||
    (c instanceof HTMLLabelElement && c.control === trigger);
  for (const c of region.querySelectorAll<HTMLElement>(CONTROLS)) {
    if (own(c)) continue;
    const b = c.getBoundingClientRect();
    if (b.width === 0 || b.height === 0) continue;
    if (row?.contains(c) && b.width * b.height >= rowArea / 2) continue;
    if (onScreen(c, b)) out.push(b);
  }
  for (const c of region.querySelectorAll<HTMLElement>(LABELS)) {
    if (own(c) || c.closest(CONTROLS)) continue;
    const b = wordsBox(c);
    if (b && onScreen(c, b)) out.push(b);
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

interface TooltipProps {
  label: React.ReactNode;
  shortcut?: string;
  /**
   * false for a control whose own visible words already say what it is (a
   * labeled rail tab): its tooltip opens for the keyboard only.
   */
  hover?: boolean;
  side?: TooltipPrimitive.Positioner.Props["side"];
  /**
   * Nothing to say for now: the trigger stays in place, so its control never
   * remounts (and loses focus) as a tooltip comes and goes, and nothing opens.
   */
  disabled?: boolean;
  /**
   * The part of its trigger it sits beside, when the trigger is a whole row:
   * Generate's "Only open seats" opens on the row's words too, and sits beside
   * the switch.
   */
  anchor?: string;
  /**
   * Opens only while its control shows no words of its own (an icon, where the
   * panel is narrow) or they're cut short.
   */
  wordless?: boolean;
  /**
   * A bar's own cut title: its whole words go right under the bar from the
   * title's start, never over the button beside it. What has scrolled under a
   * bar changes by the pixel, so the tooltip doesn't move to clear it.
   */
  under?: boolean;
  /**
   * Its words are what the control is for (a rating's math), so a finger, which
   * has no hover, opens them with a tap, and a second tap or one elsewhere
   * closes them.
   */
  tap?: boolean;
  /**
   * More than words: a chart or a few numbers under the label, in a
   * popover's card. A finger opens it by pressing and holding the control.
   */
  card?: React.ReactNode;
  children: React.ReactElement;
}

/** What the tooltip's own code listens for on its control, once it's awake. */
const LISTENS = [
  "onPointerEnter",
  "onPointerDown",
  "onPointerMove",
  "onPointerUp",
  "onPointerCancel",
  "onMouseMove",
  "onMouseOver",
  "onMouseLeave",
  "onFocus",
  "onBlur",
  "onKeyDown",
  "onClick",
  "onClickCapture",
  "onContextMenu",
] as const;
type Listens = (typeof LISTENS)[number];
type Handlers = Partial<Record<Listens, (e: React.SyntheticEvent) => void>>;

/** One control's tooltip: the control, and the tooltip's handlers once awake. */
interface Control {
  readonly element: React.RefObject<HTMLElement | null>;
  /** The awake tooltip's own; null while it sleeps. */
  readonly awake: React.RefObject<Handlers | null>;
  /** The focus that woke it, for the tooltip to answer once it's here. */
  readonly focus: React.RefObject<React.SyntheticEvent | null>;
}

/**
 * The one way to give a control a tooltip. Every interactive element gets one
 * (CLAUDE.md), and if it has a shortcut, `shortcut` shows it.
 *
 * The tooltip sleeps until a pointer or the keyboard's focus first reaches its
 * control: a course's page has a hundred, and Base UI's own trigger and popup
 * on each were a quarter to a third of the time every click in the scheduler
 * took. The control is drawn once and stays; what wakes is `AwakeTooltip`,
 * beside it.
 */
function WithTooltip(props: TooltipProps) {
  const { label, shortcut, anchor, card, children } = props;
  const { disabled = false, wordless = false, under = false } = props;
  const [awake, setAwake] = React.useState(false);
  const [open, setOpen] = React.useState(false);
  const id = React.useId();
  React.useEffect(listenForInput, []);
  // A finger can't hover, so it wakes only what a tap or a hold opens.
  const forFinger = props.tap === true || card !== undefined;
  const latest = React.useRef({ disabled, forFinger });
  latest.current = { disabled, forFinger };
  const [{ control, on }] = React.useState(() => {
    const control: Control = {
      element: { current: null },
      awake: { current: null },
      focus: { current: null },
    };
    const on = {
      ref: (el: HTMLElement | null) => {
        // Another element in the control's place: its tooltip starts over.
        // The same one comes again whenever the control's own ref changes.
        if (!el || el === control.element.current) return;
        if (control.awake.current) setAwake(false);
        control.element.current = el;
      },
    } as Handlers & { ref: React.RefCallback<HTMLElement> };
    const asleep = () => !control.awake.current && !latest.current.disabled;
    const wakeByPointer = (e: React.SyntheticEvent) => {
      const { pointerType } = e as React.PointerEvent;
      if (pointerType === "touch" && !latest.current.forFinger) return;
      // At once: Base UI listens for the `mouseenter` that comes next.
      flushSync(() => setAwake(true));
    };
    for (const name of LISTENS)
      on[name] = (e) => {
        if (asleep()) {
          if (name === "onPointerEnter" || name === "onPointerDown")
            wakeByPointer(e);
          if (name === "onFocus") {
            // It may come while React is drawing (an effect moved focus), so
            // it waits its turn. React clears an event's `currentTarget`.
            const { currentTarget } = e;
            control.focus.current = Object.create(e, {
              currentTarget: { value: currentTarget },
            });
            setAwake(true);
            return;
          }
        }
        control.awake.current?.[name]?.(e);
      };
    return { control, on };
  });
  const element = useRender({
    render: children,
    props: {
      ...on,
      "data-slot": "tooltip-trigger",
      // How Base UI finds a tooltip's control inside another's.
      "data-base-ui-tooltip-trigger": disabled ? undefined : "",
      // Only while it's open: a popover's trigger has its own.
      ...(open && !disabled ? { "data-popup-open": "" } : {}),
      // Its words, so e2e/tooltips.spec.ts can find an icon without one and a
      // tooltip that only repeats its control's own words.
      "data-tooltip": disabled
        ? undefined
        : typeof label === "string"
          ? label
          : "",
      // Holding ⌘ draws it over the control (~/features/keys/key-badges).
      "data-shortcut": shortcut || undefined,
      // What it sits beside, when that's a part of the trigger (a switch
      // row's switch): where e2e/tooltips.spec.ts measures its gap.
      "data-tooltip-anchor": anchor || undefined,
      "data-tooltip-under": under ? "" : undefined,
      "data-tooltip-wordless": wordless ? "" : undefined,
      // A press of its own, not the tooltip's: the Screens gate's cursor
      // check tells words you can press from words with only a tooltip.
      // It reads the child's own `onClick` prop and nothing deeper: one a
      // component adds inside itself, or by another event, isn't seen.
      "data-presses": (children.props as { onClick?: unknown }).onClick
        ? ""
        : undefined,
      // Its words describe the control while they show.
      "aria-describedby": open && !disabled ? id : undefined,
    } as Record<string, unknown>,
  });
  return (
    <>
      {element}
      {awake ? (
        <AwakeTooltip
          {...props}
          id={id}
          control={control}
          open={open}
          setOpen={setOpen}
        />
      ) : null}
    </>
  );
}

/**
 * Base UI's trigger, given the control that's already on the page: it takes
 * the control for its own and hands its handlers over, drawing nothing.
 */
function TakeOver({
  control,
  ref,
  ...props
}: { control: Control; ref?: React.Ref<HTMLElement> } & Record<
  string,
  unknown
>) {
  React.useImperativeHandle(ref, () => control.element.current as HTMLElement);
  React.useLayoutEffect(() => {
    if (import.meta.env.DEV)
      for (const name of Object.keys(props))
        if (/^on[A-Z]/.test(name) && !LISTENS.some((l) => l === name))
          throw new Error(`Tooltip: add ${name} to LISTENS (ui/tooltip.tsx)`);
    control.awake.current = props as Handlers;
  });
  return null;
}

/** The tooltip itself, from when its control could first show it. */
function AwakeTooltip({
  label,
  shortcut,
  side,
  card,
  hover = true,
  disabled = false,
  anchor,
  wordless = false,
  under = false,
  tap = false,
  id,
  control,
  open,
  setOpen,
}: Omit<TooltipProps, "children"> & {
  id: string;
  control: Control;
  open: boolean;
  setOpen: (open: boolean) => void;
}) {
  const triggerRef = control.element;
  React.useEffect(() => {
    // Awake: it answers the focus that woke it, if that's still here.
    const { focus, awake } = control;
    const woke = focus.current;
    focus.current = null;
    if (woke && control.element.current?.contains(document.activeElement))
      awake.current?.onFocus?.(woke);
    return () => {
      awake.current = null;
      setOpen(false);
    };
  }, [control, setOpen]);
  const popupRef = React.useRef<HTMLDivElement>(null);
  // In a region (the sidebar), a tooltip stays inside it and covers none of its
  // controls (docs/RULES.md): Base UI places it first, unseen, then it moves to
  // the first place that covers nothing.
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
      const t = anchorOf(trigger, anchor).getBoundingClientRect();
      const p = popup.getBoundingClientRect();
      const r = region.getBoundingClientRect();
      if (under) {
        setPlace({ side: "bottom", align: "start", offset: OFFSETS[0] });
        return;
      }
      setPlace(
        (p.width > 0 &&
          chooseTooltipPlace(
            t,
            { width: p.width, height: p.height },
            r,
            keepBoxes(region, anchorOf(trigger, anchor), popup),
            { side: preferred },
            // The other rows of its trigger's list: it takes a side clear of
            // them where one is clear of its controls too.
            siblingRows(anchorOf(trigger, anchor)),
          )) || { side: preferred, align: "center" },
      );
    };
    frame = requestAnimationFrame(choose);
    return () => cancelAnimationFrame(frame);
  }, [placing, region, preferred, anchor, under, triggerRef]);
  const hold = useLongPress(card ? () => setOpen(true) : null);
  // The pointer of the press now under way: a tap opens a `tap` tooltip
  // only for a finger (or a pen), which can't hover it open.
  const pressedWith = React.useRef<string | null>(null);
  const tapProps = tap
    ? {
        onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
          pressedWith.current = e.pointerType;
          hold.onPointerDown?.(e);
        },
        onClick: () => {
          const finger =
            pressedWith.current === "touch" || pressedWith.current === "pen";
          pressedWith.current = null;
          if (!finger) return;
          if (!open) {
            const trigger = triggerRef.current;
            setRegion(trigger ? regionOf(trigger) : null);
            setPlace(null);
          }
          setOpen(!open);
        },
      }
    : {};
  // A hover turned away by the quiet moment. Base UI asks once, as the
  // pointer comes in, so a pointer that reached a control just after a menu
  // closed and stayed there never saw its tooltip. It's asked again when
  // the moment ends, if the pointer hasn't left.
  const waiting = React.useRef<(() => void) | null>(null);
  React.useEffect(() => () => waiting.current?.(), []);
  const openAfterQuiet = (trigger: HTMLElement) => {
    waiting.current?.();
    let timer = 0;
    const stop = () => {
      window.clearTimeout(timer);
      trigger.removeEventListener("pointerleave", stop);
      trigger.removeEventListener("pointerdown", stop);
      waiting.current = null;
    };
    const ask = () => {
      const left = quietUntil - performance.now();
      if (left > 0) {
        timer = window.setTimeout(ask, left);
        return;
      }
      stop();
      if (!trigger.isConnected) return;
      if (wordless && showsWords(trigger)) return;
      setRegion(regionOf(trigger));
      setPlace(null);
      setOpen(true);
    };
    trigger.addEventListener("pointerleave", stop);
    trigger.addEventListener("pointerdown", stop);
    waiting.current = stop;
    ask();
  };
  return (
    <Tooltip
      disabled={disabled}
      open={disabled ? false : open}
      onOpenChange={(next, details) => {
        // Esc closes the tooltip and still reaches the page: a field or a
        // list that closes on Esc shouldn't need a second press.
        if (details.reason === "escape-key") {
          details.allowPropagation();
          // It takes that press only while its control is what you're on. One
          // still up a moment after focus left it (a row that opened its
          // details) goes, and the press is the page's.
          if (!triggerRef.current?.matches(":hover, :focus, :focus-within")) {
            details.cancel();
            setOpen(false);
            return;
          }
        }
        if (next) {
          if (!hover && details.reason === "trigger-hover") return;
          if (wordless && triggerRef.current && showsWords(triggerRef.current))
            return;
          const now = performance.now();
          if (now < quietUntil) {
            if (
              details.reason === "trigger-hover" &&
              triggerRef.current &&
              movedSinceQuiet(details.event)
            )
              openAfterQuiet(triggerRef.current);
            return;
          }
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
      <TooltipTrigger
        onKeyDown={(e) => {
          if (isTyping(e)) setOpen(false);
        }}
        {...hold}
        {...tapProps}
        // A tap of its own opens and closes it, not Base UI's press.
        closeOnClick={tap ? false : undefined}
        render={<TakeOver control={control} />}
      />
      <TooltipContent
        id={id}
        ref={popupRef}
        anchor={() =>
          triggerRef.current ? anchorOf(triggerRef.current, anchor) : null
        }
        // A card is tall: under its control, where a list or a panel has
        // room, rather than over the bar above.
        side={side ?? (card === undefined ? undefined : "bottom")}
        {...(region
          ? {
              side: place?.side ?? preferred,
              align: place?.align,
              collisionBoundary: region,
              sideOffset: place?.offset ?? OFFSETS[0],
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
            {wholeWords(label)}
            {shortcut ? <Kbd>{shortcut}</Kbd> : null}
          </>
        ) : (
          <>
            <p className="flex items-center gap-1.5">
              <span>{wholeWords(label)}</span>
              {shortcut ? <Kbd>{shortcut}</Kbd> : null}
            </p>
            {card}
          </>
        )}
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * A tooltip's words, wrapping only at spaces: a hyphenated word is kept on one
 * line ("four-year"), in a span that doesn't wrap, so the words read as typed.
 * Anything but a string is left as it is.
 */
function wholeWords(label: React.ReactNode): React.ReactNode {
  if (typeof label !== "string" || !/\w-\w/.test(label)) return label;
  // One span: the chip lays its children out as flex items, and loose
  // words beside the kept one would be items of their own, with gaps.
  return (
    <span>
      {label.split(/(\S*\w-\w\S*)/).map((part, i) =>
        i % 2 === 1 ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one fixed string
          <span key={i} data-whole-word="" className="whitespace-nowrap">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </span>
  );
}

/**
 * The part of `trigger` a tooltip sits beside: `anchor`; else what a click on
 * it takes, which for a row's one control is the row (its `::after` covers it:
 * ~/ui/list-row `ROW_COVER`); else all of it.
 */
function anchorOf(trigger: HTMLElement, anchor: string | undefined): Element {
  if (anchor) return trigger.querySelector(anchor) || trigger;
  return hitArea(trigger);
}

/** The box a click on `el` lands in: its row, when its `::after` covers it. */
function hitArea(el: HTMLElement): Element {
  if (typeof getComputedStyle !== "function") return el;
  const after = getComputedStyle(el, "::after");
  const covers =
    after.position === "absolute" &&
    after.content !== "none" &&
    after.content !== "" &&
    after.top === "0px" &&
    after.left === "0px" &&
    after.right === "0px" &&
    after.bottom === "0px";
  return (covers && el.offsetParent) || el;
}

/** Whether a control shows words of its own, whole: none cut short. */
function showsWords(el: HTMLElement): boolean {
  if (el.innerText.trim() === "") return false;
  // A line saying a shorter form of itself (~/ui/fitting-line).
  if (el.querySelector('[data-fitting-form]:not([data-fitting-form="0"])'))
    return false;
  // Cut across (an ellipsis) or down (a two-line clamp).
  return ![el, ...el.querySelectorAll<HTMLElement>("*")].some(
    (e) =>
      e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1,
  );
}

const HOLD_MS = 450;
/** A finger that moves this far is scrolling, not holding. */
const HOLD_SLOP_PX = 10;

/**
 * Press and hold with a finger: `onHold` after a moment, and the tap that
 * lifting would make doesn't count. Null for no hold (and no handlers).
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
  wholeWords,
};
