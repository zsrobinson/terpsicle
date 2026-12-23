import { Drawer } from "@base-ui/react/drawer";
import { cn } from "cn";
import {
  type ComponentProps,
  isValidElement,
  type ReactNode,
  useEffect,
  useState,
} from "react";
import { HapticTap } from "./haptic";
import { RowSize } from "./list-row";
import { focusQuietly } from "./popup-focus";
import { RADIUS } from "./radius";
import { usePageIndent } from "./sheet-indent";
import { WithTooltip } from "./tooltip";

// The phone sheet (docs/COHESION.md §1.5): what a desktop popover becomes
// on a phone, a Base UI Drawer from the bottom edge with a grabber, a
// keyline and the drawer's offset along its top, square like the rest of
// the Ink brand. A swipe down (a quick flick is enough), a tap above it or
// Esc closes it, and the page behind scales back (./sheet-indent.tsx), from
// wherever it was opened, the workbench drawer included. Its
// heading is the caller's, wrapped in `SheetTitle` so the sheet is named by
// it: `<PageHeader size="panel" title={<SheetTitle render={<span />}>…`.
//
// Detents, as iOS names them: by default the sheet is as tall as what's in
// it (up to the screen, less the gap at the top). With
// `detents={["medium", "large"]}` it opens at half the screen, and a drag or
// a tap on the grabber takes it to full and back.
//
// Motion is the drawer docs': --dur-sheet (450ms) on --ease-sheet, and a
// release as quick as the fling. Reduce Motion: no slide and no scale-back,
// the sheet fades.
//
// It's modal over everything, the phone's tab bar included, as iOS's sheets
// are: it goes to the end of <body>, past the tab bar (z-40), with its own
// backdrop, wherever it was opened from. Opened inside the workbench drawer
// (a Base UI drawer too, inside the page's stacking context), Base UI would
// nest it in that drawer's portal, under the tab bar and with no backdrop:
// a course's Reviews preview ended under the bar.

/**
 * The sheet's name for assistive tech: wrap the visible heading in it, an
 * `<h2>` of its own or the element `render` gives.
 */
function SheetTitle({
  render,
  id,
  ...props
}: ComponentProps<typeof Drawer.Title>) {
  // The rendered element's own id, if it has one, is the one the sheet
  // points at.
  const own = isValidElement<{ id?: string }>(render)
    ? render.props.id
    : undefined;
  return <Drawer.Title render={render} id={id ?? own} {...props} />;
}

type Detent = "medium" | "large";

/** Where every sheet goes: the end of the page, over the tab bar. */
function topLayer(): HTMLElement | undefined {
  return typeof document === "undefined" ? undefined : document.body;
}

// Base UI's snap points: a fraction of the viewport. The large sheet is the
// screen less its top gap, so 1 lands it there (and marks `data-expanded`).
/**
 * A sheet's surface, the workbench drawer's too: the popover step off
 * the page, and the page's own color (`bg-bg`) inside it is that same step,
 * so panels that paint the page (a sidebar layer, a sticky section label, a
 * footer) are one surface with the sheet, never a darker pane in dark.
 */
export const SHEET_SURFACE = "bg-raised [--bg:var(--raised)]";

const SNAP: Record<Detent, number> = { medium: 0.5, large: 1 };

/** A field the software keyboard comes up for. */
function isTextEntry(el: EventTarget | null): boolean {
  if (el instanceof HTMLTextAreaElement) return true;
  if (el instanceof HTMLInputElement)
    return !/^(button|checkbox|color|file|image|radio|range|reset|submit)$/.test(
      el.type,
    );
  return el instanceof HTMLElement && el.isContentEditable;
}

function Sheet({
  open,
  onOpenChange,
  onOpenChangeComplete,
  detents,
  children,
  className,
  onFocus,
  finalFocus,
  ...props
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** After the sheet has finished sliding in or away. */
  onOpenChangeComplete?: (open: boolean) => void;
  /** Medium and large, or leave it out to fit what's in it. */
  detents?: readonly Detent[];
  children: ReactNode;
  className?: string;
} & Omit<ComponentProps<typeof Drawer.Popup>, "children" | "className">) {
  const steps = detents && detents.length > 1 ? detents : null;
  const first = steps ? SNAP[steps[0] ?? "medium"] : null;
  const [snap, setSnap] = useState<number | string | null>(first);
  // Every opening starts at the first detent, wherever the last one ended.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setSnap(first);
  }
  const large = snap === SNAP.large;
  // The page scales back behind every sheet, the workbench drawer's too
  // (./sheet-indent.tsx).
  const holdPage = usePageIndent();
  useEffect(
    () => (open && holdPage ? holdPage() : undefined),
    [open, holdPage],
  );
  return (
    <Drawer.Root
      open={open}
      onOpenChange={(next) => onOpenChange(next)}
      onOpenChangeComplete={onOpenChangeComplete}
      {...(steps
        ? {
            snapPoints: steps.map((d) => SNAP[d]),
            snapPoint: snap,
            onSnapPointChange: setSnap,
          }
        : {})}
    >
      <Drawer.VirtualKeyboardProvider>
        <Drawer.Portal container={topLayer()}>
          <Drawer.Backdrop
            // Base UI leaves a nested drawer's backdrop out; on screen ours
            // is never nested (above).
            forceRender
            className={cn(
              "fixed inset-0 z-40 min-h-dvh bg-scrim",
              // Fades as the sheet is dragged away. With detents, Base UI's
              // progress runs from large to medium (the undimmed detent of
              // Maps), but a modal sheet dims the page at both, as iOS does.
              !steps && "opacity-[calc(1-var(--drawer-swipe-progress,0))]",
              "transition-opacity duration-(--dur-sheet) ease-sheet data-swiping:duration-0",
              "data-ending-style:opacity-0 data-starting-style:opacity-0",
              "data-ending-style:duration-[calc(var(--drawer-swipe-strength,1)*var(--dur-indent))]",
              // iOS 26 draws the page under Safari's bars; an absolute
              // backdrop reaches under them where a fixed one stops short.
              "supports-[-webkit-touch-callout:none]:absolute",
              "motion-reduce:transition-opacity! motion-reduce:duration-(--dur-base)!",
            )}
          />
          <Drawer.Viewport
            // Every sheet, whatever its popup's slot: toasts go under it
            // (styles.css).
            data-sheet-viewport=""
            className="fixed inset-0 z-50 flex items-end justify-center"
          >
            <Drawer.Popup
              data-slot="sheet"
              data-detent={steps ? (large ? "large" : "medium") : undefined}
              {...props}
              // No tooltip over the button it hands focus back to.
              finalFocus={focusQuietly(finalFocus)}
              onFocus={(event) => {
                onFocus?.(event);
                // The keyboard would cover half a medium sheet: a field
                // taking focus takes the sheet to large first.
                if (steps && !large && isTextEntry(event.target))
                  setSnap(SNAP.large);
              }}
              className={cn(
                "relative flex w-full flex-col text-fg shadow-drawer outline-none ring-1 ring-keyline",
                SHEET_SURFACE,
                RADIUS.sheetTop,
                "[--sheet-gap:calc(max(var(--safe-top),1.25rem)+0.5rem)]",
                steps
                  ? "h-[calc(100dvh-var(--sheet-gap))]"
                  : "max-h-[calc(100dvh-var(--sheet-gap))]",
                // Under the finger, then back on the sheet's curve.
                "[transform:translateY(calc(var(--drawer-snap-point-offset,0px)+var(--drawer-swipe-movement-y,0px)))]",
                "transition-transform duration-(--dur-sheet) ease-sheet",
                "data-starting-style:[transform:translateY(calc(100%+2px))] data-ending-style:[transform:translateY(calc(100%+2px))]",
                "data-ending-style:duration-[calc(var(--drawer-swipe-strength,1)*var(--dur-indent))]",
                // What's below the screen's edge at medium becomes padding, so
                // the list inside ends where the screen does and scrolls to
                // its last row; then the home indicator's inset and the
                // keyboard's.
                steps
                  ? "pb-[calc(max(0px,calc(var(--drawer-snap-point-offset,0px)+var(--drawer-swipe-movement-y,0px)))+var(--safe-bottom)+var(--drawer-keyboard-inset,0px))]"
                  : "pb-[calc(var(--safe-bottom)+var(--drawer-keyboard-inset,0px))]",
                // Paper under the sheet when a drag lifts it past the top.
                "after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-12 after:bg-raised",
                // Reduce Motion: it fades in and out where it rests.
                "motion-reduce:data-starting-style:[transform:translateY(var(--drawer-snap-point-offset,0px))] motion-reduce:data-starting-style:opacity-0",
                "motion-reduce:data-ending-style:opacity-0",
                "motion-reduce:transition-opacity! motion-reduce:duration-(--dur-base)!",
                className,
              )}
            >
              <Grabber
                steps={steps !== null}
                large={large}
                onStep={() => setSnap(large ? first : SNAP.large)}
                onClose={() => onOpenChange(false)}
              />
              <Drawer.Content className="flex min-h-0 flex-1 flex-col">
                <RowSize size="panel">{children}</RowSize>
              </Drawer.Content>
            </Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.VirtualKeyboardProvider>
    </Drawer.Root>
  );
}

/**
 * The bar at the top. On a sheet with detents it's a button too: a tap steps
 * medium ↔ large (a drag anywhere on the sheet does the same). On one that
 * fits its content there's one place to go from here, so a tap closes it.
 */
function Grabber({
  steps,
  large,
  onStep,
  onClose,
}: {
  steps: boolean;
  large: boolean;
  onStep: () => void;
  onClose: () => void;
}) {
  const bar = (
    // The workbench drawer's grabber, so every sheet has the one.
    <span className="h-1 w-8 shrink-0 rounded-full bg-hairline-strong" />
  );
  if (!steps)
    return (
      // The pointer's alone, as the tap above the sheet is: Esc closes it
      // from the keyboard, and a screen reader's own way out from there.
      <div
        aria-hidden="true"
        data-slot="sheet-handle"
        onClick={onClose}
        // Down to the title's line: what's above the sheet closes it anyway.
        className="relative mx-auto flex cursor-pointer h-4 w-28 shrink-0 items-center justify-center pt-1 after:absolute after:inset-x-0 after:top-0 after:h-8"
      >
        {bar}
      </div>
    );
  const label = large ? "Lower the sheet" : "Raise the sheet";
  return (
    <WithTooltip label={label}>
      <button
        type="button"
        aria-label={label}
        data-slot="sheet-grabber"
        onClick={onStep}
        className="relative mx-auto flex h-6 w-28 shrink-0 items-center justify-center rounded-lg"
      >
        {bar}
        {/* A tap that steps a detent ticks; the drag that ends on one can't. */}
        <HapticTap />
      </button>
    </WithTooltip>
  );
}

export { Sheet, SheetTitle };
