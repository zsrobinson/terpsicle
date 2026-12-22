import { Drawer } from "@base-ui/react/drawer";
import { cn } from "cn";
import {
  type CSSProperties,
  type ReactNode,
  type Ref,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { DrawerSnap } from "~/core/schema";
import { useKeyboardUp } from "~/hooks/use-keyboard";
import {
  peekHeight,
  type SafeInsets,
  snapHeights,
  topBarHeight,
} from "~/lib/drawer-heights";
import { isTextEntry } from "~/lib/keyboard";
import { RADIUS } from "~/ui/radius";
import { SHEET_SURFACE } from "~/ui/sheet";
import { Skeleton } from "~/ui/skeleton";
import { type ToastWords, useFrontToast } from "~/ui/toast";
import { WithTooltip } from "~/ui/tooltip";
import { useClearOfToast } from "./clear-of-toast";
import { RAISE } from "./drawer-raise";

// A workbench on a phone (SPEC §2; docs/PRODUCT-MODEL.md §2.3): the same
// sidebar, in a bottom drawer with three detents. No bespoke mobile
// screens, so a product's views only have to work in the sidebar. This file
// loads only on phones (Base UI's Drawer comes with it, in its own chunk);
// each product wraps it with its header and what moves the drawer.
//
// - Peek: one 56px row on the tab bar, the tool's name and its one-line
//   status ("Courses · 4 courses, 14 credits"). The row is the handle: a
//   tap raises the drawer. Nothing of the panel shows, so the drawer never
//   covers the canvas's empty state, its title or the tab bar. It's there
//   all the same, laid out behind the tab bar, so a finger pulls it up
//   whole from the first pixel. While a toast is up, the row says it, with
//   its Undo, and is the handle still.
// - Half: the handle, the header (the tool strip, or a drill-in's own Back
//   row in its place) and the panel, with the canvas above it.
// - Full: the panel alone, under the family bar; the tab bar steps aside.
//   With the keyboard up the header does too.
//
// It snaps between them on `--dur-sheet`, and doesn't move under Reduce
// Motion.
//
// It's Base UI's Drawer, as the kit's Sheet is (~/ui/sheet), but never
// modal and never closed: it's part of the page. So it lives in the page,
// inside the sheet indent (~/ui/sheet-indent), and scales back with the
// page when a sheet opens over it; and it has a Drawer.Provider of its own,
// so that being always open doesn't hold the page scaled back.

function useViewportHeight(): number {
  return useSyncExternalStore(
    (onChange) => {
      window.addEventListener("resize", onChange);
      return () => window.removeEventListener("resize", onChange);
    },
    () => window.innerHeight,
    () => 800,
  );
}

/** The drawer's own element: the one that moves. */
const POPUP = "[data-workbench-drawer]";

/**
 * Puts the drawer at full now, with no slide, then records the snap. The
 * inline transform is where full rests (no offset), laid out before the
 * snap's render, so the render's move to the same place has nothing to
 * animate; `useInstantRaiseCleanup` takes it off once that has landed.
 * Whatever sets another snap after this wins, and takes the inline place
 * with it: in the same task here (the snap it set may never render), and
 * in the render otherwise. The drawer never rests at full's place while
 * it says, and lays out, another snap.
 */
function raiseAtOnce(
  inside: HTMLElement,
  getSnap: () => DrawerSnap,
  setSnap: (snap: DrawerSnap) => void,
) {
  if (getSnap() === "full") return;
  const drawer = inside.closest<HTMLElement>(POPUP);
  if (drawer) {
    drawer.style.transition = "none";
    drawer.style.transform = "translateY(0px)";
    drawer.getBoundingClientRect();
  }
  setSnap("full");
  if (drawer)
    queueMicrotask(() => {
      if (getSnap() !== "full") dropRaise(drawer);
    });
}

/**
 * Takes a raise's inline place off a drawer whose snap is no longer full,
 * with no slide: the snap's own place is where it already says it is.
 */
function dropRaise(drawer: HTMLElement) {
  if (!drawer.style.transform) return;
  drawer.style.removeProperty("transform");
  drawer.getBoundingClientRect();
  requestAnimationFrame(() => drawer.style.removeProperty("transition"));
}

/** The next snap lands at once, with no slide (`snapNextAtOnce`). */
let nextAtOnce = false;

/**
 * The drawer's next move lands at once: the browser has already shown where
 * it goes (Safari's edge swipe Back slides in a picture of the page as it
 * was), so a slide after it would move it twice.
 */
export function snapNextAtOnce(): void {
  nextAtOnce = true;
}

/** Takes the slide off a move `snapNextAtOnce` asked for, for one frame. */
function useSnapAtOnce(
  popup: RefObject<HTMLDivElement | null>,
  snap: DrawerSnap,
) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs as each new snap renders, before the browser styles its place
  useLayoutEffect(() => {
    if (!nextAtOnce) return;
    nextAtOnce = false;
    const el = popup.current;
    if (!el) return;
    // Before the browser styles the new snap's place, so nothing animates.
    el.style.transition = "none";
    const frame = requestAnimationFrame(() =>
      requestAnimationFrame(() => el.style.removeProperty("transition")),
    );
    return () => cancelAnimationFrame(frame);
  }, [popup, snap]);
}

/** Hands the drawer's place back to its classes once full has rendered. */
function useInstantRaiseCleanup(
  popup: RefObject<HTMLDivElement | null>,
  snap: DrawerSnap,
) {
  useLayoutEffect(() => {
    const el = popup.current;
    if (!el?.style.transform) return;
    // Another snap after the raise: it won.
    if (snap !== "full") return dropRaise(el);
    // A frame on, so the transition that comes back has nothing to catch.
    const frame = requestAnimationFrame(() => {
      el.style.removeProperty("transform");
      el.style.removeProperty("transition");
    });
    return () => cancelAnimationFrame(frame);
  }, [popup, snap]);
}

/**
 * The snap, on `<html data-drawer-snap>`, for the shell around the drawer
 * (the phone's tab bar steps aside at full). Gone with the drawer.
 */
function useSnapOnRoot(snap: DrawerSnap) {
  useEffect(() => {
    document.documentElement.dataset.drawerSnap = snap;
  }, [snap]);
  useEffect(
    () => () => {
      delete document.documentElement.dataset.drawerSnap;
    },
    [],
  );
}

/**
 * The status bar's and the home indicator's insets (`--safe-top` and
 * `--safe-bottom`, styles.css) and the tab bar's height (`--tab-bar-height`),
 * in pixels, off a probe padded by them: full stops that much lower, under
 * the family bar, and peek rests that much higher, on the tab bar, with its
 * panel ending above it. They change as the phone turns.
 */
function useSafeInsets(): [SafeInsets, (probe: HTMLElement | null) => void] {
  const [insets, setInsets] = useState<SafeInsets>({
    top: 0,
    bottom: 0,
    tabBar: 0,
  });
  const measure = useCallback((probe: HTMLElement | null) => {
    if (!probe) return;
    const read = () => {
      const style = getComputedStyle(probe);
      const top = Number.parseFloat(style.paddingTop) || 0;
      const bottom = Number.parseFloat(style.paddingBottom) || 0;
      const tabBar = Number.parseFloat(style.paddingLeft) || 0;
      setInsets((was) =>
        was.top === top && was.bottom === bottom && was.tabBar === tabBar
          ? was
          : { top, bottom, tabBar },
      );
    };
    read();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(read);
    observer.observe(probe, { box: "border-box" });
    return () => observer.disconnect();
  }, []);
  return [insets, measure];
}

/**
 * Transitions only once the first place has been painted: arriving (the
 * chunk loads after the page), the drawer appears where it rests rather
 * than sliding there.
 */
function usePainted(): boolean {
  const [painted, setPainted] = useState(false);
  useEffect(() => {
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setPainted(true));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, []);
  return painted;
}

/** What the drawer says at peek: the tool's (or object's) name and its status. */
export interface DrawerPeek {
  /** "Courses", "CMSC351". */
  name: string;
  /**
   * One line of facts: "4 courses, 14 credits". `null` while they're still
   * being counted: a skeleton in their place, never a number that's wrong.
   */
  status?: string | null;
  /** One button at the row's end: Todo's "Add a task". */
  action?: ReactNode;
  /**
   * A control for the view behind the drawer, at the row's end: Schedule's
   * Day and Week. It gives its place to a message while one is up.
   */
  corner?: ReactNode;
}

/**
 * Who moved the drawer: a person (a drag, the handle, a field they tapped),
 * or focus landing in the panel, which goes with whatever moved it there.
 */
export type SnapBy = "person" | "focus";

export function WorkbenchDrawer({
  snap,
  getSnap,
  onSnap,
  title,
  peek,
  header,
  children,
}: {
  snap: DrawerSnap;
  /** The snap now, for events between renders. */
  getSnap: () => DrawerSnap;
  onSnap: (snap: DrawerSnap, by: SnapBy) => void;
  /** The drawer's name for a screen reader ("Sidebar"). */
  title: string;
  /** The row it rests on. */
  peek: DrawerPeek;
  /**
   * Its header at half and full: the tool strip (`ToolStrip`), or nothing
   * in a drill-in, whose Back and name lead the panel instead (one row).
   */
  header: ReactNode;
  /** The sidebar's content. */
  children: ReactNode;
}) {
  const setSnap = useCallback(
    (next: DrawerSnap) => {
      // Base UI reports a tap anywhere in the drawer as a settle where it is.
      if (next !== getSnap()) onSnap(next, "person");
    },
    [onSnap, getSnap],
  );
  const viewport = useViewportHeight();
  const [safe, measureSafeInsets] = useSafeInsets();
  // At full it reaches the family bar, which large text makes taller.
  // Its resting row, and the bars it reaches and rests on, grow with large
  // text: all three are measured at the root's size.
  // A message too long for the row makes it as tall as its words, and so
  // does a name and status stacked at large text.
  const toast = useFrontToast();
  const [rowHeight, setRowHeight] = useState(0);
  const strip = Math.max(peekHeight(), rowHeight);
  const heights = snapHeights(viewport, {
    ...safe,
    topBar: topBarHeight(),
    peek: strip,
  });
  const resting = snap === "peek";
  // The panel's size: half's, or as much more as shows. A finger's pull
  // toward full brings more of it with it.
  const pulled = `max(${heights.half}px, ${heights[snap]}px - var(--workbench-pull, 0px))`;
  // What the panel ends above: the tab bar and the indicator, or at full,
  // where the tab bar has stepped aside, the indicator alone.
  const cover = safe.bottom + (snap === "full" ? 0 : safe.tabBar);
  const keyboardUp = useKeyboardUp();
  const painted = usePainted();
  const popup = useRef<HTMLDivElement>(null);
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  usePageStaysPut();
  useSnapOnRoot(snap);
  useInstantRaiseCleanup(popup, snap);
  useSnapAtOnce(popup, snap);

  // Base UI's snap points, as heights: pixels for peek and half, and 1 (all
  // of the viewport under the top bar) for full, which is `data-expanded`.
  // Under 480px half is full's height, and Base UI keeps the one point.
  const points: Record<DrawerSnap, number> = {
    peek: heights.peek,
    half: heights.half,
    full: 1,
  };
  const snapOf = (point: number | string): DrawerSnap =>
    point === points.full ? "full" : point === points.half ? "half" : "peek";
  // Where the drawer's top rests, down from full's.
  const offset = heights.full - heights[snap];

  // At peek none of the panel shows (typing in a search box there would put
  // the results below the screen's edge): anything focused inside, from
  // the keyboard or a shortcut, raises a resting drawer. A field a finger
  // taps goes all the way up at once, with no slide: the keyboard is
  // coming, and phones pan the page to bring a field the keyboard would
  // cover into view, measuring where it is when the keyboard opens.
  // Mid-slide, that was still low on the screen; the
  // drawer then carried the field up and out of the panned view, so what
  // was typed couldn't be seen (docs/MOBILE-TESTING.md, keyboard-at-half).
  const raiseOnFocus = useCallback(
    (el: HTMLDivElement | null) => {
      if (!el) return;
      const raise = (event: FocusEvent) => {
        if (
          isTextEntry(event.target) &&
          matchMedia("(pointer: coarse)").matches
        )
          raiseAtOnce(el, getSnap, setSnap);
        else if (getSnap() === "peek") onSnap("half", "focus");
      };
      // Safari measures the field before focusin. Raise it synchronously
      // in the gesture, then focus the field the finger actually touched.
      let tap: { field: HTMLElement; x: number; y: number } | null = null;
      const touchStart = (event: TouchEvent) => {
        const touch = event.touches[0];
        tap =
          touch &&
          event.touches.length === 1 &&
          isTextEntry(event.target) &&
          event.target !== document.activeElement &&
          getSnap() !== "full"
            ? { field: event.target, x: touch.clientX, y: touch.clientY }
            : null;
      };
      const touchEnd = (event: TouchEvent) => {
        const start = tap;
        tap = null;
        const touch = event.changedTouches[0];
        if (!start || !touch || event.defaultPrevented) return;
        // A drag that started on the field isn't a tap.
        if (Math.hypot(touch.clientX - start.x, touch.clientY - start.y) > 10)
          return;
        // Both the browser's compatibility click and Base UI's keyboard
        // provider hit-test the lift point, now over a different control.
        event.preventDefault();
        event.stopPropagation();
        raiseAtOnce(el, getSnap, setSnap);
        start.field.focus({ preventScroll: true });
      };
      const raiseNow = () => raiseAtOnce(el, getSnap, setSnap);
      el.addEventListener("focusin", raise);
      el.addEventListener(RAISE, raiseNow);
      el.addEventListener("touchstart", touchStart, { passive: true });
      el.addEventListener("touchend", touchEnd, { passive: false });
      return () => {
        el.removeEventListener("focusin", raise);
        el.removeEventListener(RAISE, raiseNow);
        el.removeEventListener("touchstart", touchStart);
        el.removeEventListener("touchend", touchEnd);
      };
    },
    [getSnap, setSnap, onSnap],
  );

  // Typing with the keyboard up: at half, the keyboard covered all but the
  // drawer's header, so what was typed (search results) had nowhere to show.
  // Raise it all the way, as a phone's own search sheets do; it stays there
  // when the keyboard goes, with the results now the screen.
  const content = useRef<HTMLDivElement>(null);
  // A press on the resting row or the grabber moves the drawer, and the
  // handle it pressed may be gone at the new snap: focus goes to the one
  // that's there, so a keyboard isn't dropped on the page.
  const peekHandle = useRef<HTMLButtonElement>(null);
  const grabber = useRef<HTMLButtonElement>(null);
  const handoff = useRef(false);
  const step = (next: DrawerSnap) => {
    const focused = document.activeElement;
    handoff.current =
      focused !== null &&
      (focused === peekHandle.current || focused === grabber.current);
    setSnap(next);
  };
  useLayoutEffect(() => {
    // Nor on a control the panel has folded away with.
    const folded =
      snap === "peek" &&
      content.current?.contains(document.activeElement) === true;
    if (!handoff.current && !folded) return;
    handoff.current = false;
    const handle = snap === "peek" ? peekHandle.current : grabber.current;
    if (handle !== document.activeElement)
      handle?.focus({ preventScroll: true });
  }, [snap]);
  useEffect(() => {
    const focused = document.activeElement;
    if (
      keyboardUp &&
      isTextEntry(focused) &&
      content.current?.contains(focused)
    )
      raiseAtOnce(content.current, getSnap, setSnap);
  }, [keyboardUp, getSnap, setSnap]);
  useClearOfToast(content, toast, snap);

  return (
    <div
      ref={inPageOrder}
      // Base UI's focus guards steer Tab into and out of a popup it expects
      // at the end of the page. This one sits in the page's own order, where
      // they sent Shift+Tab from its first control round to its last.
      className="contents [&_[data-base-ui-focus-guard]]:hidden [&>[aria-owns]]:hidden"
    >
      <span
        ref={measureSafeInsets}
        aria-hidden="true"
        className="pointer-events-none invisible fixed bottom-0 left-0 h-0 w-0 pt-(--safe-top) pb-(--safe-bottom) pl-(--tab-bar-height)"
      />
      <div ref={setHost} className="contents" />
      {/* Its own provider: the page's (the sheet indent) counts open
          drawers to scale the page back, and this one is always open. */}
      <Drawer.Provider>
        <Drawer.Root
          open
          // Never closed: a flick down past peek and Esc are refused. A
          // flick that would close it from higher up rests it at peek. Esc
          // goes on to whatever else wants it.
          onOpenChange={(open, details) => {
            if (open) return;
            details.cancel();
            details.allowPropagation();
          }}
          modal={false}
          disablePointerDismissal
          snapPoints={[points.peek, points.half, points.full]}
          // A flick moves one snap, as iOS's sheets do; a long drag goes
          // where it's let go.
          snapToSequentialPoints
          snapPoint={points[snap]}
          onSnapPointChange={(point, details) => {
            if (point !== null) {
              setSnap(snapOf(point));
              return;
            }
            details.cancel();
            if (getSnap() !== "peek") setSnap("peek");
          }}
        >
          <Drawer.Portal container={host}>
            <Drawer.VirtualKeyboardProvider>
              <Drawer.Viewport
                // Under the top bar: full is all of it. It lets taps through
                // to the calendar; only the drawer itself takes them.
                className="pointer-events-none fixed inset-x-0 top-[calc(--spacing(12)+var(--safe-top))] bottom-0 z-40"
              >
                <Drawer.Popup
                  ref={popup}
                  initialFocus={false}
                  data-snap={snap}
                  // styles.css lifts toasts above the strip while this is
                  // on the page.
                  data-workbench-drawer=""
                  // Android's Back is the page's (patches/@base-ui__react):
                  // Base UI would hand it to a close watcher on any open
                  // drawer, and this one refuses to close, so the first Back
                  // after the page loads would do nothing at all.
                  data-no-close-watcher=""
                  className={cn(
                    "group/drawer",
                    // Its edge is a ring, as a sheet's is, not a border: a
                    // border's pixel took room inside, so the panel, sized
                    // to end on the tab bar, ran 1px under it.
                    "pointer-events-auto absolute inset-x-0 top-0 flex h-full flex-col bg-raised shadow-drawer outline-none ring-1 ring-keyline",
                    // One surface: the panels inside paint the page's color
                    // (`bg-bg`, the sidebar's on a desktop), so in here the
                    // page is the sheet. Without it, dark's panes were a
                    // step darker than the sheet around them (review r7).
                    SHEET_SURFACE,
                    RADIUS.sheetTop,
                    // Where it rests, plus the finger's drag.
                    "[transform:translateY(calc(var(--workbench-offset)+var(--drawer-swipe-movement-y,0px)))]",
                    painted &&
                      "transition-transform duration-(--dur-sheet) ease-sheet motion-reduce:transition-none",
                    // Paper under it when a drag lifts it past full.
                    "after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-12 after:bg-bg",
                  )}
                  style={
                    {
                      "--workbench-offset": `${offset}px`,
                      // Base UI registers its own so that nothing inside the
                      // drawer inherits it; the row and the panel do this.
                      "--workbench-pull": "var(--drawer-swipe-movement-y, 0px)",
                      // A finger's drag moves the drawer, never the page (Base
                      // UI decides drag or scroll); a pinch still zooms the
                      // page. (Safari may not know the value and keep `none`.)
                      touchAction: "pinch-zoom",
                    } as CSSVars
                  }
                >
                  <Drawer.Title className="sr-only">{title}</Drawer.Title>
                  <div
                    ref={content}
                    // The drawer is full height and slides down; size the
                    // inside to what's showing so its scroll area ends above
                    // the tab bar and the home indicator, or at the keyboard
                    // when it's up (the paper runs on under them). On its way
                    // up it has full's size at once, and on its way down it
                    // gives that up as it goes, so there's never a blank under
                    // it. Never less than the resting row.
                    className={cn(
                      "relative flex flex-col",
                      // Keyed to the drawer's swipe by a rule on this element,
                      // not Tailwind's group variant, whose `:is(.group *)`
                      // form restyled everything in the drawer at each
                      // touch-down (Base UI marks a swipe from there).
                      painted &&
                        snap !== "full" &&
                        "transition-[height] duration-(--dur-sheet) ease-sheet [[data-workbench-drawer][data-swiping]_&]:transition-none motion-reduce:transition-none",
                    )}
                    style={{
                      height: `max(calc(${pulled} - max(var(--drawer-keyboard-inset, 0px), ${cover}px)), ${strip}px)`,
                    }}
                  >
                    {resting ? (
                      <PeekRow
                        ref={peekHandle}
                        peek={peek}
                        toast={toast}
                        onHeight={setRowHeight}
                        onRaise={() => step("half")}
                      />
                    ) : null}
                    {/* One place in the tree at every snap: a keyboard's focus
                        stays on the grabber as it steps, and at rest both are
                        there under the row, for the finger that pulls it. */}
                    <Grabber
                      ref={grabber}
                      snap={snap}
                      onSnap={step}
                      resting={resting}
                    />
                    {/* What a push or a Back slides (transitions.css). At
                        rest it's behind the tab bar and unseen, so nothing in
                        it is there to look at or press, though focus still
                        finds it and raises it; there from a pull's first
                        pixels, and until the drawer is down again. */}
                    <div
                      data-drawer-page=""
                      className={cn(
                        "flex min-h-0 flex-1 flex-col overflow-clip bg-raised",
                        resting &&
                          "transition-opacity delay-(--dur-sheet) duration-0 [[data-workbench-drawer][data-swiping]_&]:transition-none motion-reduce:transition-none",
                      )}
                      style={
                        resting
                          ? {
                              opacity:
                                "clamp(0, tan(atan2(-1 * var(--workbench-pull, 0px), 2px)), 1)",
                            }
                          : undefined
                      }
                    >
                      {/* With the keyboard up, what's typed and what it
                          finds have the room, as the tab bar steps aside
                          too. */}
                      {header && !(keyboardUp && snap === "full") ? (
                        <div
                          inert={resting}
                          aria-hidden={resting || undefined}
                          className="contents"
                        >
                          {header}
                        </div>
                      ) : null}
                      {/* The panel. A finger drags the drawer from anywhere
                          (from a list, only once it's scrolled to its top); a
                          mouse only from the header above the panel, so a
                          click on a row that isn't a button isn't taken for a
                          drag, and text can be selected. What's in it stays in
                          its box rather than spill under the tab bar: clipped,
                          not `hidden`, which a scrollIntoView inside would
                          scroll, Back and all. */}
                      <Drawer.Content
                        ref={raiseOnFocus}
                        data-drawer-panel=""
                        className="flex min-h-0 flex-1 flex-col overflow-clip"
                      >
                        {children}
                      </Drawer.Content>
                    </div>
                  </div>
                </Drawer.Popup>
              </Drawer.Viewport>
            </Drawer.VirtualKeyboardProvider>
          </Drawer.Portal>
        </Drawer.Root>
      </Drawer.Provider>
    </div>
  );
}

/**
 * Keeps the drawer in the Tab order. Base UI's portal takes everything in it
 * out of the order (`tabindex="-1"`, the old value in `data-tabindex`) when
 * focus moves to the page, and puts it back when focus comes in through its
 * guards, which this drawer doesn't use (above). Left out, Tab skipped the
 * sidebar, and a list with nothing left to Tab to couldn't be scrolled from
 * the keyboard (axe's scrollable-region-focusable). This runs as focus
 * leaves, after Base UI's own capturing listener has done that.
 */
function inPageOrder(root: HTMLDivElement | null) {
  if (!root) return;
  const restore = () => {
    for (const el of root.querySelectorAll<HTMLElement>("[data-tabindex]")) {
      const was = el.dataset.tabindex;
      delete el.dataset.tabindex;
      if (was) el.setAttribute("tabindex", was);
      else el.removeAttribute("tabindex");
    }
  };
  root.addEventListener("focusout", restore);
  return () => root.removeEventListener("focusout", restore);
}

type CSSVars = CSSProperties & Record<`--${string}`, string>;

const NEXT_SNAP: Record<DrawerSnap, DrawerSnap> = {
  peek: "half",
  half: "full",
  full: "peek",
};

/**
 * The bar at the top at half and full: drag the drawer anywhere to resize
 * it, or tap this to step half → full → peek. A real button, so a keyboard
 * and a screen reader can move the drawer too. Its row is 20px, the same in
 * every product, so the panel has the rest; it's 24px itself (WCAG 2.5.8),
 * and a finger has 44px, a little over the drawer's edge and a little under
 * the row, above the tools' icons.
 */
function Grabber({
  ref,
  snap,
  onSnap,
  resting,
}: {
  ref: Ref<HTMLButtonElement>;
  snap: DrawerSnap;
  onSnap: (snap: DrawerSnap) => void;
  /** Under the resting row, which is the handle then. */
  resting: boolean;
}) {
  const next = NEXT_SNAP[snap];
  return (
    <WithTooltip
      label={next === "peek" ? "Lower the panel" : "Raise the panel"}
    >
      <button
        ref={ref}
        type="button"
        aria-label={next === "peek" ? "Lower the panel" : "Raise the panel"}
        onClick={() => onSnap(next)}
        inert={resting}
        aria-hidden={resting || undefined}
        data-drawer-grabber=""
        className="relative z-10 mx-auto -mb-1 flex h-6 w-16 shrink-0 items-center justify-center rounded-lg pb-1 after:absolute after:inset-x-0 after:-top-3.5 after:-bottom-1.5"
      >
        <span className={cn("h-1 w-8 bg-hairline-strong", RADIUS.dot)} />
      </button>
    </WithTooltip>
  );
}

/**
 * The app fills the screen and never scrolls as a page (styles.css), but
 * iOS Safari scrolls it anyway to bring a focused field above the keyboard,
 * measuring where the field was when it was tapped. A field tapped low in
 * the drawer then rose with it to the top, and the scroll carried it (and
 * the drawer's header) off the top of the screen: "you're no longer able to
 * see where you're typing" (the mobile lab's keyboard-at-half on iOS). The
 * drawer has already put the field where the keyboard can't cover it, so
 * any scroll of the page is undone. (Base UI's keyboard provider does this
 * for modal drawers only.)
 */
function usePageStaysPut() {
  useEffect(() => {
    const undo = () => {
      if (window.scrollY !== 0 || window.scrollX !== 0) window.scrollTo(0, 0);
    };
    addEventListener("scroll", undo);
    return () => removeEventListener("scroll", undo);
  }, []);
}

/** " · " between the row's name and its status. */
function Dot({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn("text-faint", className)}>
      ·
    </span>
  );
}

/**
 * The drawer at rest: one row on the tab bar, the tool's name and its
 * status, under the grabber's bar. The whole row is the handle, a real
 * button: a tap (or Enter) raises the drawer to half. Its name says both
 * what's there and what it does.
 *
 * While a toast is up its words take the place of the row's, and its button
 * the corner's: what just happened is said where the hand is, and the handle
 * under it still works. A row that adds something (Todo's +) keeps its
 * button: what was added is often followed by another.
 */
function PeekRow({
  ref,
  peek,
  toast,
  onHeight,
  onRaise,
}: {
  ref: Ref<HTMLButtonElement>;
  peek: DrawerPeek;
  toast: ToastWords | null;
  /** The row's height: taller than the peek with a long message, or stacked. */
  onHeight: (px: number) => void;
  onRaise: () => void;
}) {
  const row = useRef<HTMLDivElement>(null);
  // Before it paints, so a long message never starts under the tab bar, and
  // again as it rewraps: turned on its side, two lines became one, and the
  // drawer stayed a line too tall.
  const words = toast ? `${toast.message} ${toast.description ?? ""}` : null;
  // The name and status too: at large text on a small phone they stack.
  const shown = words ?? `${peek.name} ${peek.status ?? ""}`;
  // biome-ignore lint/correctness/useExhaustiveDependencies: measured again for new words
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) {
      onHeight(0);
      return;
    }
    onHeight(el.offsetHeight);
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => onHeight(el.offsetHeight));
    observer?.observe(el);
    return () => {
      observer?.disconnect();
      onHeight(0);
    };
  }, [shown, onHeight]);
  const says = toast
    ? [toast.message, toast.description].filter(Boolean).join(". ")
    : peek.status
      ? `${peek.name}, ${peek.status}`
      : peek.name;
  return (
    <div
      ref={row}
      data-drawer-message={toast ? "" : undefined}
      // Over the panel's own first rows, and off them as a finger pulls. Its
      // corners are the drawer's, which can't clip (its shadow, the paper
      // under it).
      className={cn(
        "@container/peek fade-in-0 absolute inset-x-0 top-0 z-20 flex animate-in items-center bg-raised duration-(--dur-quick) motion-reduce:animate-none",
        // The tool strip under it is a few pixels taller, which would show
        // as the drawer comes down.
        "after:absolute after:inset-x-0 after:top-full after:h-2 after:bg-raised",
        RADIUS.sheetTop,
      )}
      // Gone over the pull's first 24px. (The tangent of an angle's own
      // ratio: CSS can't divide a length by a length everywhere yet.)
      style={{
        opacity:
          "clamp(0, 1 + tan(atan2(var(--workbench-pull, 0px), 24px)), 1)",
      }}
    >
      {/* Too narrow for the words beside their button (large text on a
          small phone), the button goes under them, at the end. */}
      <div className="flex min-w-0 flex-1 items-center self-stretch @max-[16rem]/peek:flex-wrap">
        <WithTooltip label="Raise the panel">
          <button
            ref={ref}
            type="button"
            data-drawer-peek=""
            // What's there, then what a press does; it starts with the words
            // the row shows, so voice control finds it by them.
            aria-label={`${says}. Raise the panel`}
            onClick={onRaise}
            className="flex min-h-14 min-w-0 flex-1 items-center self-stretch px-4 pt-2 text-left text-sm outline-offset-[-2px] @max-[16rem]/peek:basis-full"
          >
            <span
              aria-hidden="true"
              className={cn(
                "-translate-x-1/2 absolute top-2 left-1/2 h-1 w-8 bg-hairline-strong",
                RADIUS.dot,
              )}
            />
            {toast ? (
              <span
                // A new message is a new line, coming in from the drawer's foot.
                key={`${toast.id} ${words}`}
                className="slide-in-from-bottom-2 fade-in-0 min-w-0 animate-in text-balance py-3 leading-snug duration-(--dur-base) ease-out motion-reduce:animate-none"
              >
                {toast.message}
                {toast.description ? (
                  <span className="block text-muted text-xs">
                    {toast.description}
                  </span>
                ) : null}
              </span>
            ) : (
              // Too narrow for both on one line (large text on a small
              // phone), the status goes under the name, on up to two lines,
              // rather than both being cut.
              <span className="flex min-w-0 items-center gap-1.5 @max-[16rem]/peek:flex-col @max-[16rem]/peek:items-start @max-[16rem]/peek:gap-0 @max-[16rem]/peek:py-2">
                <span className="emph-heading min-w-0 @max-[16rem]/peek:max-w-full truncate">
                  {peek.name}
                </span>
                {peek.status === null ? (
                  <>
                    <Dot className="@max-[16rem]/peek:hidden" />
                    <Skeleton className="h-3 w-32 shrink" />
                  </>
                ) : peek.status ? (
                  <>
                    <Dot className="@max-[16rem]/peek:hidden" />
                    {/* Cut before the name is, which says whose it is. */}
                    <span className="emph-secondary min-w-0 shrink-[999] truncate @max-[16rem]/peek:line-clamp-2 @max-[16rem]/peek:whitespace-normal">
                      {peek.status}
                    </span>
                  </>
                ) : null}
              </span>
            )}
          </button>
        </WithTooltip>
        {toast?.action || peek.action || peek.corner ? (
          <div className="flex shrink-0 items-center gap-2 pt-2 pr-3 @max-[16rem]/peek:ml-auto @max-[16rem]/peek:pt-0 @max-[16rem]/peek:pb-2">
            {toast ? toast.action : peek.corner}
            {peek.action}
          </div>
        ) : null}
      </div>
    </div>
  );
}
