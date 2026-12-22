import { ContextMenu } from "@base-ui/react/context-menu";
import { Menu } from "@base-ui/react/menu";
import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cn } from "cn";
import { CheckIcon, ChevronLeft, ChevronRight } from "lucide-react";
import {
  type ComponentProps,
  type ComponentType,
  createContext,
  type KeyboardEvent,
  lazy,
  type ReactElement,
  type ReactNode,
  type Ref,
  Suspense,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { Button } from "./button";
import { MenuPositioner } from "./dropdown-menu";
import { GlideFill } from "./glide";
import { HapticTap } from "./haptic";
import {
  MENU_CHECK,
  MENU_CHECK_ROOM,
  MENU_ITEM,
  MENU_POPUP,
  MENU_SEPARATOR,
} from "./popup";
import { byPointer, focusWithoutRing } from "./popup-focus";
import { useDismissOnly } from "./popup-press";
import { RADIUS } from "./radius";
import { SEGMENT, SEGMENTS } from "./segmented-control";
import type { Sheet as SheetComponent } from "./sheet";
import { quietTooltips, WithTooltip } from "./tooltip";
import { useBackCloses } from "./use-back-closes";

// One menu, two shapes (docs/COHESION.md): from `md` up it's a Base UI Menu
// under its trigger; below, on phones, the same items fill a sheet from the
// bottom edge, headed by the menu's title, the way iOS shows an action sheet.
// Callers write it once:
//
//   <ActionMenu title="Plans" tooltip="Switch plans" trigger={<Button>…}>
//     <ActionMenuRadioGroup value={plan} onValueChange={setPlan}>
//       <ActionMenuRadioItem value="a" hint="5 courses · 16 credits">Plan A</…>
//     </ActionMenuRadioGroup>
//     <ActionMenuSeparator />
//     <ActionMenuItem icon={<Plus />} onSelect={newPlan}>New plan</…>
//   </ActionMenu>
//
// A row's right-click menu is the same items in `ActionContextMenu`: a
// context menu at the pointer on a desktop, and on a phone a long press
// opens the same sheet. Feature code builds every menu from these two
// (./menus.test.ts holds it to that), so no menu on a phone is a small
// desktop dropdown.
//
// The desktop menu is the kit's DropdownMenu card and rows (./popup.ts):
// Ink's look (a raised card, a hairline, the soft gray highlight) with the
// popups' growth from the trigger (POPUP_MOTION). The phone's
// sheet is ./sheet.tsx, loaded only on phones.

/** Below `md` (768px), where the family bar becomes the phone's bars. */
const PHONE_QUERY = "(max-width: 767.98px)";

function subscribe(onChange: () => void) {
  const media = window.matchMedia(PHONE_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

/**
 * Whether menus are sheets here: below `md`, where the phone's tab bar is.
 * The kit reads the width itself (it imports only core).
 */
function usePhoneMenus(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(PHONE_QUERY).matches,
    () => false,
  );
}

// The drawer stays out of every desktop page's first load: a phone mounting
// a menu loads it then, before the first tap.
const LazySheet = lazy<ComponentType<ComponentProps<typeof SheetComponent>>>(
  () => import("./sheet").then((m) => ({ default: m.Sheet })),
);

type Shape =
  | { kind: "menu" }
  | {
      kind: "sheet";
      /** The sheet's title: a group label that only repeats it isn't drawn. */
      title: ReactNode;
      close: () => void;
      /** The submenu showing in the list's place, if one is. */
      sub: string | null;
      openSub: (id: string | null) => void;
      /** Where a submenu's items go while it shows. */
      pane: HTMLElement | null;
    };

const ShapeContext = createContext<Shape>({ kind: "menu" });
const RadioContext = createContext<{
  value: string;
  onValueChange: (value: string) => void;
} | null>(null);

function ActionMenu({
  trigger,
  tooltip,
  tooltipCard,
  shortcut,
  title,
  description,
  align = "start",
  side = "bottom",
  open: controlledOpen,
  onOpenChange,
  finalFocus,
  done,
  className,
  children,
}: {
  /** The button that opens it, as an element: `<Button>Plan A</Button>`. */
  trigger: ReactElement;
  /** The trigger's tooltip; null where its visible words say it all (docs/RULES.md §7). */
  tooltip: ReactNode;
  /** More for the tooltip to show: `WithTooltip`'s `card`. */
  tooltipCard?: ReactNode;
  shortcut?: string;
  /** Names the menu, and heads the sheet on phones. */
  title: ReactNode;
  /** A muted line under the sheet's title ("Spring 2027"). */
  description?: ReactNode;
  align?: "start" | "center" | "end";
  /** Where the desktop menu opens: under its trigger, or beside it (a sidebar's). */
  side?: "bottom" | "right";
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /**
   * Where focus goes as it closes, when not back to the trigger: a field an
   * item just put in the trigger's place (a rename), or `false` to leave it
   * where an item sent it.
   */
  finalFocus?: () => HTMLElement | false | null;
  /**
   * For a menu you pick many things in: the words of the sheet's one action
   * on a phone, always in reach at its foot, which closes it ("Show 214
   * courses"). Back closes it too, with what's picked kept. A desktop's menu
   * leaves the page beside it to say so.
   */
  done?: ReactNode;
  /** Classes for the desktop menu's card (a width, say). */
  className?: string;
  children: ReactNode;
}) {
  const phone = usePhoneMenus();
  const [ownOpen, setOwnOpen] = useState(false);
  const open = controlledOpen ?? ownOpen;
  const setOpen = (next: boolean) => {
    if (controlledOpen === undefined) setOwnOpen(next);
    onOpenChange?.(next);
  };
  const triggerRef = useRef<HTMLElement>(null);
  const headingId = useId();
  // A press outside the desktop menu only closes it (docs/RULES.md);
  // the phone's sheet has a backdrop of its own.
  const popup = useRef<HTMLDivElement>(null);
  useDismissOnly(popup);

  if (!phone)
    return (
      <Menu.Root
        open={open}
        onOpenChange={(next) => setOpen(next)}
        // Not modal, as the kit's menus have been: a modal menu hides the
        // page from assistive tech while leaving it focusable.
        modal={false}
      >
        <WithTooltip
          label={tooltip}
          disabled={tooltip === null}
          shortcut={shortcut}
          card={tooltipCard}
          side={side === "right" ? "right" : undefined}
        >
          <Menu.Trigger
            ref={(el: HTMLElement | null) => {
              triggerRef.current = el;
            }}
            render={trigger}
          />
        </WithTooltip>
        <Menu.Portal>
          <MenuPositioner side={side} align={align} sideOffset={6}>
            <Menu.Popup
              ref={popup}
              // Named by its title, as the phone's sheet is, not by the
              // trigger's words (a plan's name, an avatar).
              aria-labelledby={headingId}
              data-slot="action-menu"
              // A menu handing focus back to its trigger shouldn't pop the
              // trigger's tooltip over what was just picked, nor, closed
              // by a pointer, its focus ring (`handBack`).
              finalFocus={(type) => {
                quietTooltips();
                // The caller's own, where it says one (null: the trigger).
                const own = finalFocus?.();
                if (own !== undefined && own !== null) return own;
                if (focusMovedOn()) return false;
                // A pointer's close: back to the trigger without the ring
                // (docs/RULES.md), a frame later, to the trigger as it
                // is then: what was picked may have redrawn it (Chat's
                // Leave), and focusing the one it replaced left focus on
                // the page.
                if (byPointer(type)) {
                  requestAnimationFrame(() => {
                    const trigger = triggerRef.current;
                    if (trigger?.isConnected) focusWithoutRing(trigger);
                  });
                  return false;
                }
                return true;
              }}
              className={cn(MENU_POPUP, className)}
            >
              <GlideFill />
              <span id={headingId} hidden>
                {title}
              </span>
              {children}
            </Menu.Popup>
          </MenuPositioner>
        </Menu.Portal>
      </Menu.Root>
    );

  return (
    <>
      <WithTooltip
        label={tooltip}
        disabled={tooltip === null}
        shortcut={shortcut}
        card={tooltipCard}
      >
        <SheetTrigger
          render={trigger}
          ref={triggerRef}
          open={open}
          onOpen={() => setOpen(true)}
        />
      </WithTooltip>
      <MenuSheet
        open={open}
        onOpenChange={setOpen}
        title={title}
        description={description}
        done={done}
        // Back to the trigger, which a finger's tap didn't focus.
        finalFocus={() => {
          quietTooltips();
          return (
            finalFocus?.() ??
            (focusMovedOn() ? false : stillHere(triggerRef.current))
          );
        }}
      >
        {children}
      </MenuSheet>
    </>
  );
}

/**
 * Whether focus went on to something else while the menu closed (a field an
 * item opened, a tab double-clicked as the menu faded): it stays there, as it
 * did on Radix, rather than going back to the trigger. Base UI asks once the
 * closing animation ends.
 */
function focusMovedOn(): boolean {
  const active = document.activeElement;
  return (
    active instanceof HTMLElement &&
    active !== document.body &&
    !active.closest(
      '[data-slot="action-menu"], [data-slot="action-submenu"], [data-slot="action-sheet"]',
    )
  );
}

/**
 * Where a sheet hands focus back: `el` while it's on the page, or nowhere.
 * Never Base UI's fallback, the last thing focused that's still here: after
 * a Delete took the trigger's row away, that was the Undo toast's button,
 * which holds the toast open while it has focus.
 */
function stillHere(el: HTMLElement | null): HTMLElement | false {
  return el?.isConnected ? el : false;
}

/**
 * A menu's phone shape: its items in a sheet, headed by its title. A
 * submenu's items take the list's place, under a row that goes back.
 */
function MenuSheet({
  open,
  onOpenChange,
  title,
  description,
  done,
  finalFocus,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  /** As `ActionMenu`'s. */
  done?: ReactNode;
  finalFocus: () => HTMLElement | boolean | null;
  children: ReactNode;
}) {
  useBackCloses(open && done !== undefined, () => onOpenChange(false));
  const headingId = useId();
  const list = useRef<HTMLDivElement>(null);
  const [pane, setPane] = useState<HTMLDivElement | null>(null);
  const [sub, setSub] = useState<string | null>(null);
  // Every opening starts on the menu's own list.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setSub(null);
  }
  const shape: Shape = {
    kind: "sheet",
    title,
    close: () => onOpenChange(false),
    sub,
    openSub: setSub,
    pane,
  };
  // The last row ends a sheet's padding (16px, its sides') above the
  // bottom edge; the sheet itself adds the home indicator's inset.
  const listClass = "min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4";
  return (
    <Suspense fallback={null}>
      <LazySheet
        open={open}
        onOpenChange={onOpenChange}
        aria-labelledby={headingId}
        data-slot="action-sheet"
        // Focus starts on the chosen item (or the first).
        initialFocus={() =>
          list.current?.querySelector<HTMLElement>(
            '[aria-checked="true"], [role^="menuitem"]:not([aria-disabled="true"])',
          ) ?? true
        }
        finalFocus={finalFocus}
      >
        <div className="shrink-0 px-4 pt-1.5 pb-2">
          <p id={headingId} className="emph-heading text-sm">
            {title}
          </p>
          {description ? (
            <p className="emph-secondary text-xs">{description}</p>
          ) : null}
        </div>
        <div
          ref={list}
          role="menu"
          aria-labelledby={headingId}
          hidden={sub !== null}
          onKeyDown={moveFocus}
          className={listClass}
        >
          <ShapeContext.Provider value={shape}>
            {children}
          </ShapeContext.Provider>
        </div>
        <div
          ref={setPane}
          role="menu"
          aria-labelledby={headingId}
          hidden={sub === null}
          onKeyDown={moveFocus}
          className={listClass}
        />
        {done === undefined ? null : (
          <div className="shrink-0 border-hairline border-t px-4 pt-3 pb-4">
            <Button className="w-full" onClick={() => onOpenChange(false)}>
              {done}
            </Button>
          </div>
        )}
      </LazySheet>
    </Suspense>
  );
}

/**
 * A menu's sheet with no trigger of its own: a phone's one sheet for a list,
 * opened on whichever row was tapped (Todo's tasks). The same rows as an
 * `ActionMenu`'s, for a page that only has it on a phone.
 */
function ActionSheet({
  opener,
  finalFocus,
  ...props
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  /**
   * The row's own button, asked for as the sheet closes: focus goes back to
   * it. Not whatever had focus as it opened: Safari doesn't focus a button
   * on a tap.
   */
  opener: () => HTMLElement | null;
  /** As `ActionMenu`'s: `false` leaves focus where an item sent it. */
  finalFocus?: () => HTMLElement | false | null;
  children: ReactNode;
}) {
  return (
    <MenuSheet
      {...props}
      finalFocus={() => {
        quietTooltips();
        return finalFocus?.() ?? (focusMovedOn() ? false : stillHere(opener()));
      }}
    />
  );
}

/** Whether a finger (or a button) is down now, kept by `useHeldPointer`. */
let held = false;
let watching = false;

/** Starts keeping `held`, once for the page. */
function useHeldPointer(on: boolean): void {
  useEffect(() => {
    if (!on || watching) return;
    watching = true;
    addEventListener(
      "pointerdown",
      () => {
        held = true;
      },
      true,
    );
    for (const end of ["pointerup", "pointercancel"])
      addEventListener(
        end,
        () => {
          held = false;
        },
        true,
      );
  }, [on]);
}

/**
 * A long press opens its sheet under the finger, and lifting it then taps
 * whatever item it's over: "Bookmark instead" bookmarked a course as its
 * menu opened. The click that comes with that release is dropped; any
 * later tap is the person's.
 */
function dropReleaseClick(): void {
  if (!held) return;
  const drop = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
  };
  const released = () => {
    removeEventListener("pointerup", released, true);
    removeEventListener("pointercancel", released, true);
    addEventListener("click", drop, { capture: true, once: true });
    // Only the click the release brings, if the browser sends one.
    setTimeout(() => removeEventListener("click", drop, true), 400);
  };
  addEventListener("pointerup", released, true);
  addEventListener("pointercancel", released, true);
}

/**
 * A row's menu: a right click on it opens it at the pointer; on a phone a
 * long press opens the same items as a sheet headed by `title`, as an
 * iPhone's long-press menu does. The row is `target`; the children are the
 * `ActionMenu…` items an `ActionMenu` takes.
 */
function ActionContextMenu({
  target,
  title,
  description,
  className,
  children,
}: {
  /** What a right click or a long press lands on: the row, the card. */
  target: ReactElement;
  /** Names the menu, and heads the sheet on phones: the row's own name. */
  title: ReactNode;
  description?: ReactNode;
  /** Classes for the desktop menu's card. */
  className?: string;
  children: ReactNode;
}) {
  const phone = usePhoneMenus();
  const [open, setOpen] = useState(false);
  useHeldPointer(phone);
  const headingId = useId();
  // Typed as Base UI types its trigger (a div, unless `target` is another).
  const row = useRef<HTMLDivElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  useDismissOnly(popup);
  const backToPage = () => {
    quietTooltips();
    return !focusMovedOn();
  };
  return (
    <>
      <ContextMenu.Root
        // On a phone Base UI only spots the long press (or Android's
        // context menu): its menu stays shut and the sheet opens.
        open={open && !phone}
        onOpenChange={(next) => {
          if (next && phone) dropReleaseClick();
          setOpen(next);
        }}
      >
        <ContextMenu.Trigger
          ref={row}
          render={target}
          // The row keeps its highlight while its menu is open (the
          // `menu-open` variant in styles.css), on a phone's sheet too.
          // Base UI's data-popup-open can't say it: a row that's also a
          // tooltip's trigger gets that from its tooltip.
          data-menu-open={open ? "" : undefined}
        />
        {phone ? null : (
          <ContextMenu.Portal>
            <MenuPositioner
              // Its top-left corner just right of the pointer.
              side="right"
              align="start"
              sideOffset={2}
            >
              <ContextMenu.Popup
                ref={popup}
                aria-labelledby={headingId}
                data-slot="action-menu"
                finalFocus={backToPage}
                className={cn(MENU_POPUP, className)}
              >
                <GlideFill />
                {/* A right-click menu opens away from its row, so it says
                    what it's for (the sheet on a phone does the same). */}
                <div
                  id={headingId}
                  className="truncate px-2 py-1 text-xs text-muted"
                >
                  {title}
                </div>
                {children}
              </ContextMenu.Popup>
            </MenuPositioner>
          </ContextMenu.Portal>
        )}
      </ContextMenu.Root>
      {phone ? (
        <MenuSheet
          open={open}
          onOpenChange={setOpen}
          title={title}
          description={description}
          finalFocus={() => {
            quietTooltips();
            return focusMovedOn() ? false : stillHere(row.current);
          }}
        >
          {children}
        </MenuSheet>
      ) : null}
    </>
  );
}

/** Arrow keys, Home and End move between a sheet's items, as in a menu. */
function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
  const keys = ["ArrowDown", "ArrowUp", "Home", "End"];
  if (!keys.includes(event.key)) return;
  const items = [
    ...event.currentTarget.querySelectorAll<HTMLElement>(
      '[role^="menuitem"]:not([aria-disabled="true"])',
    ),
  ];
  if (items.length === 0) return;
  event.preventDefault();
  const at = items.indexOf(document.activeElement as HTMLElement);
  const next =
    event.key === "Home"
      ? 0
      : event.key === "End"
        ? items.length - 1
        : event.key === "ArrowDown"
          ? (at + 1) % items.length
          : (at - 1 + items.length) % items.length;
  items[next]?.focus();
}

/** The caller's trigger, opening the phone's sheet. */
function SheetTrigger({
  render,
  ref,
  open,
  onOpen,
  ...props
}: {
  render: ReactElement;
  ref: Ref<HTMLElement>;
  open: boolean;
  onOpen: () => void;
}) {
  return useRender({
    render,
    ref,
    props: mergeProps<"button">(props, {
      "aria-haspopup": "dialog",
      "aria-expanded": open,
      onClick: onOpen,
    }),
    state: { popupOpen: open },
    stateAttributesMapping: {
      popupOpen: (on) => (on ? { "data-popup-open": "" } : null),
    },
  });
}

// ── Items ─────────────────────────────────────────────────────────────────

// The desktop menu's rows are the kit's menu rows.
const menuItemClass = MENU_ITEM;

// The phone's rows: 44px targets, the soft gray under a finger, the chosen
// one marked by its check alone, never a darker fill (docs/RULES.md). A
// sheet's rows are Tab's, not a menu's arrows', so each has the row's ring.
const sheetItemClass =
  "focus-ring relative flex min-h-11 w-full select-none items-center gap-3 px-4 py-2 text-left text-sm active:bg-hover focus-visible:bg-hover aria-checked:font-medium aria-[current=page]:font-medium aria-disabled:opacity-40 [-webkit-tap-highlight-color:transparent] [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_[data-integration]>svg]:mr-2 [&_[data-integration]]:flex [&_[data-integration]]:items-center";

/** The label, with an optional muted line under it. */
function ItemText({
  label,
  hint,
  note,
}: {
  label: ReactNode;
  hint?: ReactNode;
  /**
   * An item's own note, or a sheet's line for its tooltip: it describes the item (the
   * caller's `aria-describedby`) rather than naming it, as the tooltip did.
   */
  note?: { id: string; text: string };
}) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate">{label}</span>
      {hint ? (
        // Two lines at most, where a menu's width runs out.
        <span
          data-item-hint=""
          // Its own weight, under a checked item's medium label.
          className="line-clamp-2 text-pretty font-normal text-muted text-xs"
        >
          {hint}
        </span>
      ) : null}
      {note ? (
        <span
          id={note.id}
          aria-hidden="true"
          data-item-hint=""
          // text-xs's own 16px a line: `leading-snug`'s 16.5 put every row
          // after it on a half pixel (review round 11; docs/RULES.md).
          className="block text-pretty text-muted text-xs leading-4"
        >
          {note.text}
        </span>
      ) : null}
    </span>
  );
}

function Shortcut({ keys }: { keys?: string }) {
  if (!keys) return null;
  return (
    <span className="ml-auto pl-3 text-xs tracking-widest text-muted">
      {keys}
    </span>
  );
}

/** The check: lucide's, at 16px. */
function Check({ className }: { className?: string }) {
  return <CheckIcon aria-hidden="true" className={cn("size-4", className)} />;
}

type ItemProps = {
  children: ReactNode;
  /** A muted line under the label ("5 courses · 16 credits"). */
  hint?: ReactNode;
  /**
   * Worth knowing, not needed to choose ("Chat's rules, in a few lines"):
   * its tooltip in the menu (side left), and in the sheet, where nothing
   * hovers, its muted line. What the choice turns on is a `note`.
   */
  tooltip?: string;
  icon?: ReactNode;
  /** Shown in the desktop menu; phones have no keyboard. */
  shortcut?: string;
  disabled?: boolean;
  /** Red words for an action that removes something (Undo follows it). */
  variant?: "default" | "destructive";
  /**
   * Press twice, for a big delete (docs/decisions.md, "Press twice for big
   * deletes"): the first press turns the item red and asks this in place
   * ("Delete Main plan?"); the second runs it. No dialog.
   */
  confirm?: string;
};

/** How long a pressed-once item waits for its second press. */
export const CONFIRM_WAIT_MS = 4000;

/**
 * A press-twice item's state: `armed` after the first press, back to
 * calm after `CONFIRM_WAIT_MS`. `press` says whether this press runs it.
 */
export function usePressTwice(confirm: string | undefined) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(false), CONFIRM_WAIT_MS);
    return () => clearTimeout(timer);
  }, [armed]);
  return {
    armed: Boolean(confirm) && armed,
    /** True when this press should run the action. */
    press: () => {
      if (!confirm || armed) return true;
      setArmed(true);
      return false;
    },
  };
}

// A pressed-once item: a soft red fill (DESIGN §5, never a solid one), the
// question in its place.
const armedClass =
  "bg-error-soft font-medium text-error pointer-coarse:data-highlighted:bg-error-soft";

/** An action. The menu closes as it runs, unless it's `keepOpen`. */
function ActionMenuItem({
  children,
  hint,
  tooltip,
  icon,
  shortcut,
  disabled,
  variant = "default",
  keepOpen = false,
  confirm,
  note,
  onSelect,
}: ItemProps & {
  onSelect?: () => void;
  /**
   * What picking it does that its label doesn't say, where a finger and a
   * pointer both read it: a muted line under the label in either shape. It
   * describes the item rather than naming it.
   */
  note?: string;
  /** Stays open after it runs, to say how it went (a sign-out that failed). */
  keepOpen?: boolean;
}) {
  const shape = useContext(ShapeContext);
  const noteId = useId();
  const { armed, press } = usePressTwice(confirm);
  const tone = variant === "destructive" && "text-error";
  // The question replaces the label; said aloud as it changes.
  const label = armed ? <span aria-live="assertive">{confirm}</span> : children;
  const line = note ?? (shape.kind === "sheet" ? tooltip : undefined);
  const described = line ? { id: noteId, text: line } : undefined;
  if (shape.kind === "menu")
    return (
      <ItemTooltip label={armed ? "Press again to delete" : tooltip}>
        <Menu.Item
          disabled={disabled}
          // The first press of a press-twice item keeps the menu open.
          closeOnClick={!keepOpen && (!confirm || armed)}
          aria-describedby={line ? noteId : undefined}
          onClick={() => {
            if (press()) onSelect?.();
          }}
          data-variant={variant}
          data-armed={armed || undefined}
          className={cn(menuItemClass, tone, armed && armedClass)}
        >
          {icon}
          <ItemText
            label={label}
            hint={armed ? undefined : hint}
            note={described}
          />
          <Shortcut keys={shortcut} />
          {/* A choice ticks; a destructive one stays silent (its Undo ticks). */}
          {variant === "destructive" ? null : <HapticTap />}
        </Menu.Item>
      </ItemTooltip>
    );
  return (
    <button
      type="button"
      role="menuitem"
      aria-disabled={disabled || undefined}
      aria-describedby={line ? noteId : undefined}
      data-variant={variant}
      data-armed={armed || undefined}
      onClick={() => {
        if (disabled) return;
        if (!press()) return;
        onSelect?.();
        if (!keepOpen) shape.close();
      }}
      className={cn(sheetItemClass, tone, armed && armedClass)}
    >
      {icon}
      <ItemText
        label={label}
        hint={armed ? undefined : hint}
        note={described}
      />
      {variant === "destructive" ? null : <HapticTap />}
    </button>
  );
}

/** An item's tooltip in the desktop menu (docs/decisions.md, "Tooltips on controls, not on menu options"). */
function ItemTooltip({
  label,
  children,
}: {
  label: string | undefined;
  children: ReactElement;
}) {
  if (!label) return children;
  return (
    <WithTooltip label={label} side="left">
      {children}
    </WithTooltip>
  );
}

/**
 * A link: another page, or a product. `render` swaps in the router's
 * `<Link>`; `current` marks the page you're on.
 */
function ActionMenuLinkItem({
  children,
  hint,
  tooltip,
  icon,
  shortcut,
  href,
  render,
  current,
  currentClassName,
}: Omit<ItemProps, "disabled" | "variant"> & {
  href?: string;
  render?: ReactElement;
  current?: boolean;
  /** The current page's look beside its check: `font-medium` unless given. */
  currentClassName?: string;
}) {
  const shape = useContext(ShapeContext);
  const noteId = useId();
  const note =
    shape.kind === "sheet" && tooltip ? { id: noteId, text: tooltip } : null;
  const content = (
    <>
      {icon}
      <ItemText label={children} hint={hint} note={note ?? undefined} />
      {current ? <Check /> : null}
      {shape.kind === "menu" && !current ? <Shortcut keys={shortcut} /> : null}
      <HapticTap />
    </>
  );
  if (shape.kind === "menu")
    return (
      <ItemTooltip label={tooltip}>
        <Menu.LinkItem
          href={href}
          render={render}
          // As the sheet does: following a link (a new tab, say) is a pick.
          closeOnClick
          aria-current={current ? "page" : undefined}
          className={cn(
            menuItemClass,
            current && (currentClassName ?? "font-medium"),
          )}
        >
          {content}
        </Menu.LinkItem>
      </ItemTooltip>
    );
  return (
    <SheetLink
      href={href}
      render={render}
      current={current}
      currentClassName={currentClassName}
      describedBy={note?.id}
      onPick={shape.close}
    >
      {content}
    </SheetLink>
  );
}

function SheetLink({
  href,
  render,
  current,
  currentClassName = "font-medium",
  describedBy,
  onPick,
  children,
}: {
  href?: string;
  render?: ReactElement;
  current?: boolean;
  currentClassName?: string;
  describedBy?: string;
  onPick: () => void;
  children: ReactNode;
}) {
  return useRender({
    defaultTagName: "a",
    render,
    props: mergeProps<"a">(
      {
        role: "menuitem",
        href,
        "aria-current": current ? "page" : undefined,
        "aria-describedby": describedBy,
        onClick: onPick,
        className: cn(sheetItemClass, current && currentClassName),
      },
      { children },
    ),
  });
}

/** A pick-one set (a term, a plan, a sort). Picking closes the menu. */
function ActionMenuRadioGroup({
  value,
  onValueChange,
  label,
  children,
}: {
  value: string;
  onValueChange: (value: string) => void;
  /** A small heading over the set. */
  label?: string;
  children: ReactNode;
}) {
  const shape = useContext(ShapeContext);
  const labelId = useId();
  if (shape.kind === "menu")
    return (
      <Menu.RadioGroup
        value={value}
        onValueChange={(next: string) => onValueChange(next)}
        aria-labelledby={label ? labelId : undefined}
      >
        {label ? <GroupLabel id={labelId}>{label}</GroupLabel> : null}
        {children}
      </Menu.RadioGroup>
    );
  return (
    <fieldset className="min-w-0" aria-labelledby={label ? labelId : undefined}>
      {label ? <GroupLabel id={labelId}>{label}</GroupLabel> : null}
      <RadioContext.Provider value={{ value, onValueChange }}>
        {children}
      </RadioContext.Provider>
    </fieldset>
  );
}

/**
 * `icon` for a row without one in a menu where others have theirs: the
 * column kept empty, so every label starts in one place.
 */
const NO_ICON = <span aria-hidden="true" className="size-4 shrink-0" />;

function ActionMenuRadioItem({
  value,
  children,
  hint,
  icon,
  disabled,
}: Omit<ItemProps, "shortcut" | "variant"> & { value: string }) {
  const shape = useContext(ShapeContext);
  const radio = useContext(RadioContext);
  if (shape.kind === "menu")
    return (
      <Menu.RadioItem
        value={value}
        disabled={disabled}
        closeOnClick
        className={cn(menuItemClass, MENU_CHECK_ROOM)}
      >
        {icon}
        <ItemText label={children} hint={hint} />
        <span className={MENU_CHECK}>
          <Menu.RadioItemIndicator>
            <Check />
          </Menu.RadioItemIndicator>
        </span>
        <HapticTap />
      </Menu.RadioItem>
    );
  const checked = radio?.value === value;
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={checked}
      aria-disabled={disabled || undefined}
      onClick={() => {
        if (disabled) return;
        radio?.onValueChange(value);
        shape.close();
      }}
      className={sheetItemClass}
    >
      {icon}
      <ItemText label={children} hint={hint} />
      {checked ? <Check /> : null}
      <HapticTap />
    </button>
  );
}

/**
 * A pick-one set in one row, drawn as the kit's segmented control: its
 * label, then the segments (the account menu's Theme, docs/PRODUCT-MODEL.md
 * §2.5). In a menu each segment is a radio item, so the arrow keys reach it
 * as they reach any row. Picking keeps the menu open: the change shows at
 * once, and the menu holds more.
 */
function ActionMenuSegments<T extends string>({
  label,
  icon,
  value,
  onValueChange,
  options,
}: {
  label: string;
  /** In the menu's icon column, so the label lines up with the items'. */
  icon?: ReactNode;
  value: T;
  onValueChange: (value: T) => void;
  options: readonly { value: T; label: string }[];
}) {
  const shape = useContext(ShapeContext);
  const labelId = useId();
  const pick = (next: string) => {
    const option = options.find((o) => o.value === next);
    if (option) onValueChange(option.value);
  };
  const segmentKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    const group = event.currentTarget;
    const segments = [
      ...group.querySelectorAll<HTMLElement>("[role='menuitemradio']"),
    ];
    const at = segments.indexOf(event.target as HTMLElement);
    if (at < 0) return;
    let next: HTMLElement | undefined;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      const rtl = getComputedStyle(group).direction === "rtl";
      const step = (event.key === "ArrowRight") !== rtl ? 1 : -1;
      const to = (at + step + segments.length) % segments.length;
      next = segments[to];
      const option = options[to];
      if (option) pick(option.value);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      const menu = group.closest("[role='menu']");
      if (!menu) return;
      // The menu's other items in order, this row's segments aside (a
      // submenu's, in a popup of its own, aren't in it).
      const items = [
        ...menu.querySelectorAll<HTMLElement>(
          "[role^='menuitem']:not([aria-disabled='true']):not([data-disabled])",
        ),
      ].filter(
        (el) => !group.contains(el) && el.closest("[role='menu']") === menu,
      );
      const after = items.filter(
        (el) =>
          group.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING,
      );
      const before = items.filter(
        (el) =>
          group.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING,
      );
      // Around the ends, as the menu's own keys go.
      next =
        event.key === "ArrowDown"
          ? (after[0] ?? before[0])
          : (before[before.length - 1] ?? after[after.length - 1]);
    } else return;
    // Ours, not the menu's: its keys would walk the segments as rows.
    event.preventDefault();
    event.stopPropagation();
    // The menu follows focus: the item that takes it is its highlighted one.
    next?.focus({ preventScroll: true });
  };
  const row = (segments: ReactNode) => (
    <div
      data-menu-segments=""
      // One item to the menu's fill (docs/RULES.md): it slides onto
      // the row under the pointer or the keyboard as onto any row, and
      // stays while a segment has focus; a segment only darkens its words.
      data-glide-item=""
      className={cn(
        "flex items-center justify-between gap-3 whitespace-nowrap text-sm",
        RADIUS.row,
        // An item's 32px and its padding, so "Theme" lines up with the
        // items' labels beside its icon.
        // In a sheet, a phone too narrow for the label and the segments
        // side by side (320px: review r8) takes the segments onto a line
        // of their own, inside the sheet's 16px, rather than past its edge.
        shape.kind === "menu"
          ? "min-h-8 py-0.5 pr-0.5 pl-2"
          : "min-h-11 flex-wrap gap-y-2 px-4 py-0.5",
      )}
    >
      <span
        id={labelId}
        className={cn(
          "flex items-center [&_svg:not([class*='size-'])]:size-4 [&_svg]:shrink-0",
          // The items' own gap beside their icon, so the label starts
          // where theirs do: a sheet's rows have 12px (review round 11:
          // "Theme" at x 40 beside every other label at 44).
          shape.kind === "menu" ? "gap-2" : "gap-3",
        )}
      >
        {icon}
        {label}
      </span>
      {segments}
    </div>
  );
  if (shape.kind === "menu")
    return row(
      <Menu.RadioGroup
        value={value}
        onValueChange={(next: string) => pick(next)}
        aria-labelledby={labelId}
        // The row is one of the menu's rows to the keyboard, and a radio
        // group inside it: Up and Down leave it for the item above or
        // below, as from any row; Left and Right pick the segment beside.
        onKeyDown={segmentKeys}
        // Arriving by the keyboard, focus lands on the chosen segment, as
        // in any radio group.
        onFocus={(event) => {
          const from = event.relatedTarget;
          const group = event.currentTarget;
          if (from instanceof Node && group.contains(from)) return;
          if (!event.target.matches(":focus-visible")) return;
          if (event.target.getAttribute("aria-checked") === "true") return;
          group
            .querySelector<HTMLElement>("[aria-checked='true']")
            ?.focus({ preventScroll: true });
        }}
        // A 28px track, so the row is an item's 32px.
        className={cn(SEGMENTS, "h-7 md:h-7")}
      >
        {options.map((option) => (
          <Menu.RadioItem
            key={option.value}
            value={option.value}
            closeOnClick={false}
            // Under the pointer it's a step darker than the track, with ink
            // words; the chosen one stays raised. Focus keeps the ring.
            className={cn(
              SEGMENT,
              // Tighter, so the three fit a menu's width. Each at least a
              // whole pixel wide, so every segment sits on a whole pixel,
              // over the segment's own `min-w-0`.
              "min-w-whole! px-2",
              "data-highlighted:text-fg data-highlighted:not-aria-checked:bg-[color-mix(in_oklab,var(--hover),var(--fg)_6%)]",
            )}
          >
            {option.label}
            <HapticTap />
          </Menu.RadioItem>
        ))}
      </Menu.RadioGroup>,
    );
  return row(
    // biome-ignore lint/a11y/useSemanticElements: a menu's group of radio items (WAI-ARIA), not a form's fieldset
    <div role="group" aria-labelledby={labelId} className={SEGMENTS}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="menuitemradio"
          aria-checked={option.value === value}
          onClick={() => pick(option.value)}
          // Whole columns, as the menu's (above).
          className={cn(SEGMENT, "min-w-whole!")}
        >
          {option.label}
          {option.value === value ? null : <HapticTap />}
        </button>
      ))}
    </div>,
  );
}

/** A setting that turns on and off. The menu stays open between taps. */
function ActionMenuCheckboxItem({
  checked,
  onCheckedChange,
  children,
  hint,
  icon,
  shortcut,
  disabled,
}: Omit<ItemProps, "variant"> & {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  const shape = useContext(ShapeContext);
  if (shape.kind === "menu")
    return (
      <Menu.CheckboxItem
        checked={checked}
        onCheckedChange={(next: boolean) => onCheckedChange(next)}
        disabled={disabled}
        className={cn(menuItemClass, MENU_CHECK_ROOM)}
      >
        {icon}
        <ItemText label={children} hint={hint} />
        <Shortcut keys={shortcut} />
        <span className={MENU_CHECK}>
          <Menu.CheckboxItemIndicator>
            <Check />
          </Menu.CheckboxItemIndicator>
        </span>
        <HapticTap />
      </Menu.CheckboxItem>
    );
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={checked}
      aria-disabled={disabled || undefined}
      onClick={() => {
        if (!disabled) onCheckedChange(!checked);
      }}
      className={sheetItemClass}
    >
      {icon}
      <ItemText label={children} hint={hint} />
      {checked ? <Check /> : null}
      <HapticTap />
    </button>
  );
}

/** Items that belong together, under a small heading. */
function ActionMenuGroup({
  label,
  children,
}: {
  label?: string;
  children: ReactNode;
}) {
  const shape = useContext(ShapeContext);
  const labelId = useId();
  if (shape.kind === "menu")
    return (
      <Menu.Group aria-labelledby={label ? labelId : undefined}>
        {label ? <GroupLabel id={labelId}>{label}</GroupLabel> : null}
        {children}
      </Menu.Group>
    );
  return (
    <fieldset className="min-w-0" aria-labelledby={label ? labelId : undefined}>
      {label ? <GroupLabel id={labelId}>{label}</GroupLabel> : null}
      {children}
    </fieldset>
  );
}

function GroupLabel({ id, children }: { id: string; children: ReactNode }) {
  const shape = useContext(ShapeContext);
  if (shape.kind === "menu")
    return (
      <Menu.GroupLabel
        id={id}
        data-glide-skip=""
        className="px-2 py-1 text-xs text-muted"
      >
        {children}
      </Menu.GroupLabel>
    );
  return (
    <div
      id={id}
      className={cn(
        "px-4 pt-2 pb-1 text-xs text-muted",
        // Under a sheet title that already says it, it only names the group.
        children === shape.title && "sr-only",
      )}
    >
      {children}
    </div>
  );
}

/**
 * Items behind one item ("Move to…", "Credits"): a submenu beside it on a
 * desktop; on a phone they take the sheet's list's place, under a row that
 * goes back.
 */
function ActionMenuSub({
  label,
  hint,
  icon,
  className,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  /** Classes for the desktop submenu's card (a width, say). */
  className?: string;
  children: ReactNode;
}) {
  const shape = useContext(ShapeContext);
  const id = useId();
  const row = useRef<HTMLButtonElement>(null);
  const showing = shape.kind === "sheet" && shape.sub === id;
  // Focus follows the finger's place: into the submenu's chosen item (or its
  // first), then back to its row.
  const pane = shape.kind === "sheet" ? shape.pane : null;
  const goingBack = useRef(false);
  useEffect(() => {
    if (showing && pane) {
      const items = [
        ...pane.querySelectorAll<HTMLElement>(
          '[role^="menuitem"]:not([aria-disabled="true"])',
        ),
      ];
      // Past the row that goes back.
      const first =
        items.find((el) => el.getAttribute("aria-checked") === "true") ??
        items[1] ??
        items[0];
      first?.focus();
    } else if (!showing && goingBack.current) {
      goingBack.current = false;
      row.current?.focus();
    }
  }, [showing, pane]);

  if (shape.kind === "menu")
    return (
      <Menu.SubmenuRoot>
        <Menu.SubmenuTrigger
          className={cn(menuItemClass, "data-popup-open:bg-hover-weak")}
        >
          {icon}
          <ItemText label={label} hint={hint} />
          <ChevronRight aria-hidden="true" className="ml-auto text-muted" />
        </Menu.SubmenuTrigger>
        <Menu.Portal>
          <MenuPositioner>
            <Menu.Popup
              data-slot="action-submenu"
              className={cn(MENU_POPUP, className)}
            >
              <GlideFill />
              {children}
            </Menu.Popup>
          </MenuPositioner>
        </Menu.Portal>
      </Menu.SubmenuRoot>
    );
  const back = () => {
    goingBack.current = true;
    shape.openSub(null);
  };
  return (
    <>
      <button
        ref={row}
        type="button"
        role="menuitem"
        aria-haspopup="menu"
        aria-expanded={showing}
        onClick={() => shape.openSub(id)}
        // The keys a desktop submenu answers to: right goes in, left out.
        onKeyDown={(event) => {
          if (event.key !== "ArrowRight") return;
          event.preventDefault();
          shape.openSub(id);
        }}
        className={sheetItemClass}
      >
        {icon}
        <ItemText label={label} hint={hint} />
        <ChevronRight aria-hidden="true" className="text-muted" />
        <HapticTap />
      </button>
      {showing && shape.pane
        ? createPortal(
            <fieldset
              className="contents"
              onKeyDown={(event) => {
                if (event.key !== "ArrowLeft") return;
                event.preventDefault();
                back();
              }}
            >
              <button
                type="button"
                role="menuitem"
                onClick={back}
                className={cn(sheetItemClass, "font-medium")}
              >
                <ChevronLeft aria-hidden="true" className="text-muted" />
                <span className="min-w-0 flex-1 truncate">
                  {label}
                  <span className="sr-only">, back</span>
                </span>
                <HapticTap />
              </button>
              <ActionMenuSeparator />
              {children}
            </fieldset>,
            shape.pane,
          )
        : null}
    </>
  );
}

/**
 * Words in the menu that aren't an item (who's signed in, a note), padded
 * as the items are in either shape. A menu is as wide as its rows: these
 * wrap under them and never widen it (no width of their own, then all of
 * the menu's).
 */
function ActionMenuText({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const shape = useContext(ShapeContext);
  return (
    <div
      className={cn(
        "text-muted text-xs",
        shape.kind === "menu" ? "w-0 min-w-full px-2 py-1.5" : "px-4 py-2",
        className,
      )}
    >
      {children}
    </div>
  );
}

function ActionMenuSeparator() {
  const shape = useContext(ShapeContext);
  if (shape.kind === "menu")
    return <Menu.Separator className={MENU_SEPARATOR} />;
  return <hr className="my-1 h-px border-0 bg-hairline" />;
}

export {
  ActionContextMenu,
  ActionMenu,
  ActionMenuCheckboxItem,
  ActionMenuGroup,
  ActionMenuItem,
  ActionMenuLinkItem,
  ActionMenuRadioGroup,
  ActionMenuRadioItem,
  ActionMenuSegments,
  ActionMenuSeparator,
  ActionMenuSub,
  ActionMenuText,
  ActionSheet,
  NO_ICON,
  usePhoneMenus,
};
