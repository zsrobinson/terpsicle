import type { AnyRouter, ParsedLocation } from "@tanstack/react-router";
import { flushSync } from "react-dom";
import {
  type NavigationPlace,
  screenOf,
  type ViewTransitionType,
  viewTransitionType,
} from "~/core/routing/view-transition";

// Navigations animate through TanStack Router's view transitions
// (`defaultViewTransition` in src/router.tsx; docs/decisions.md, "Motion
// through view transitions"). ~/core/routing/view-transition picks the type;
// this is the browser's side of it:
//
// - Safari animates its own edge swipe Back and says so on the popstate
//   (`hasUAVisualTransition`), so that navigation gets none of ours.
// - A workbench whose drawer moves as the page changes says so
//   (`holdTransitions`), and then the drawer's own move is the animation.
// - The scheduler's sidebar follows the history itself, a frame after the URL
//   moves rather than once the router has loaded the route (`historyFollower`),
//   so its moves start their transition there.
// - Into the app from the marketing page (`enter`), its sample of the app
//   (`data-vt-sample`) and then the app's whole page carry one name, so the one
//   grows into the other. With no sample on screen to grow, there's no
//   transition.
// - `<html data-vt-type>` names the running type, for tests.
//
// Browsers without transition types (Safari before 18.2) get no transitions at
// all: the router would otherwise run an untyped one on every navigation,
// search typing included. The scheduler's drill-ins keep their own small slide
// there.

/** The name the sample and the app share (src/styles/transitions.css). */
const APP_NAME = "app";

/** How long an edge swipe stays the reason for a navigation. */
const SWIPE_WINDOW_MS = 1000;

/** History entries a follower claimed; more than this are long settled. */
const CLAIMS_KEPT = 16;

/** The phone layout (`MOBILE_QUERY` in ~/hooks/use-media-query). */
const PHONE_QUERY = "(max-width: 767.98px)";

type StartViewTransition = Document["startViewTransition"];
/** Older engines lack the method; `activeViewTransition` is newer still. */
type DocumentWithTransitions = Omit<Document, "startViewTransition"> & {
  startViewTransition?: StartViewTransition;
  activeViewTransition?: ViewTransition | null;
};

/** A push or a pop, before it starts. */
export interface PageMove {
  type: "push" | "pop";
  from: NavigationPlace;
  to: NavigationPlace;
}

let installed = false;
let swipedAt = Number.NEGATIVE_INFINITY;
/** The last pop the browser animated itself, for what moves with it. */
let browserPopAt = Number.NEGATIVE_INFINITY;
/** Whether something else is about to move for this push or pop. */
let held: ((move: PageMove) => boolean) | null = null;
/** The transition running now; a newer one takes over its cleanup. */
let running = 0;
/** Elements carrying a shared name now, whichever transition named them. */
const named = new Set<HTMLElement>();
/** What the router's running transition does once its page is rendered. */
let afterRender: (() => void) | null = null;
/**
 * History entries a view following the history decided itself (animated,
 * or kept still); the router's own transition leaves them alone.
 */
const claimed = new Set<string>();

export function supportsTypedViewTransitions(): boolean {
  return (
    typeof document !== "undefined" &&
    typeof (document as DocumentWithTransitions).startViewTransition ===
      "function" &&
    typeof CSS !== "undefined" &&
    CSS.supports("selector(:active-view-transition-type(a))")
  );
}

function install(): void {
  if (installed) return;
  installed = true;
  // Capture, so it's known before the router's own popstate listener acts.
  // Every pop sets it or clears it: a Back a sheet blocks (~/ui/use-back-closes)
  // never reaches a transition to use it up, and the router's own step
  // forward again, with no swipe, says the next move isn't Safari's.
  window.addEventListener(
    "popstate",
    (event) => {
      swipedAt = (event as PopStateEvent & { hasUAVisualTransition?: boolean })
        .hasUAVisualTransition
        ? performance.now()
        : Number.NEGATIVE_INFINITY;
      browserPopAt = swipedAt;
    },
    { capture: true },
  );
  window.addEventListener("pointerdown", answerPress, {
    capture: true,
    passive: true,
  });
}

/** The transition on screen now. */
let playing: ViewTransition | null = null;
/** Where the last press was that wasn't on one. */
let pressedAt = { x: Number.NaN, y: Number.NaN, time: 0 };
/** A second press this near the first is a double tap, not a next one. */
const SAME_SPOT_PX = 24;
/** And this soon after it: later, it's the same row pressed again on purpose. */
const DOUBLE_TAP_MS = 500;

/**
 * A press while a push or pop plays ends it, so the press lands on the page
 * that's already there: until it ends, every point is `<html>`'s, and a tap
 * on the next room did nothing for a third of a second after Back. Ended as
 * the finger comes down, so the tap itself is the browser's own. A double tap
 * on Back is still one Back.
 */
function answerPress(event: PointerEvent): void {
  const { clientX: x, clientY: y } = event;
  const time = performance.now();
  if (!playing || event.target !== document.documentElement) {
    pressedAt = { x, y, time };
    return;
  }
  const again =
    time - pressedAt.time < DOUBLE_TAP_MS &&
    Math.hypot(x - pressedAt.x, y - pressedAt.y) <= SAME_SPOT_PX;
  if (!again) playing.skipTransition();
}

function placeOf(location: ParsedLocation): NavigationPlace {
  const index = (location.state as { __TSR_index?: unknown }).__TSR_index;
  return {
    pathname: location.pathname,
    search: location.search as Record<string, unknown>,
    index: typeof index === "number" ? index : 0,
  };
}

function keyOf(location: { state: unknown; href: string }): string {
  const key = (location.state as { __TSR_key?: unknown } | null)?.__TSR_key;
  return typeof key === "string" ? key : location.href;
}

function claim(key: string): void {
  claimed.add(key);
  if (claimed.size > CLAIMS_KEPT) {
    const oldest = claimed.values().next().value;
    if (oldest !== undefined) claimed.delete(oldest);
  }
}

/**
 * Whether the move through history now is one the browser animated itself
 * (Safari's edge swipe Back), once: what Back moves (a phone's drawer) then
 * lands there at once rather than sliding again after it.
 */
export function takeBrowserAnimatedPop(): boolean {
  const animated = performance.now() - browserPopAt < SWIPE_WINDOW_MS;
  browserPopAt = Number.NEGATIVE_INFINITY;
  return animated;
}

/**
 * Starts no push or pop that `when` says will move something else, such as
 * a phone's drawer: that move is the page's. Returns how to stop asking.
 */
export function holdTransitions(when: (move: PageMove) => boolean): () => void {
  held = when;
  return () => {
    if (held === when) held = null;
  };
}

function typeFor(
  from: NavigationPlace | undefined,
  to: NavigationPlace,
): ViewTransitionType | null {
  const type = viewTransitionType({
    from,
    to,
    reduceMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    uaAnimated: performance.now() - swipedAt < SWIPE_WINDOW_MS,
    phone: window.matchMedia(PHONE_QUERY).matches,
  });
  if (from && (type === "push" || type === "pop") && held?.({ type, from, to }))
    return null;
  return type;
}

function name(el: HTMLElement): void {
  el.style.viewTransitionName = APP_NAME;
  named.add(el);
}

function unnameAll(): void {
  for (const el of named) el.style.viewTransitionName = "";
  named.clear();
}

/** The marketing page's sample of the app, when its middle is on screen. */
function sampleOnScreen(): HTMLElement | null {
  const el = document.querySelector<HTMLElement>("[data-vt-sample]");
  if (!el) return null;
  const { top, width, height } = el.getBoundingClientRect();
  const middle = top + height / 2;
  return width > 0 && height > 0 && middle > 0 && middle < window.innerHeight
    ? el
    : null;
}

/**
 * The transition the router is about to start: it calls
 * `document.startViewTransition` as soon as `types` returns. Where the
 * browser doesn't expose `document.activeViewTransition` yet, the next call
 * is caught once and handed on untouched.
 */
function nextTransition(): Promise<ViewTransition | null> {
  const doc = document as DocumentWithTransitions;
  // null between transitions where it's supported, undefined where it isn't.
  if (doc.activeViewTransition !== undefined)
    return Promise.resolve().then(() => doc.activeViewTransition ?? null);
  const start = doc.startViewTransition;
  if (!start) return Promise.resolve(null);
  const own = Object.hasOwn(doc, "startViewTransition");
  return new Promise((resolve) => {
    const once: StartViewTransition = (arg) => {
      restore();
      const transition = start.call(doc, arg);
      resolve(transition);
      return transition;
    };
    const restore = () => {
      if (doc.startViewTransition !== once) return;
      // Back to what was there: usually the prototype's own.
      if (own) doc.startViewTransition = start;
      else
        delete (doc as { startViewTransition?: unknown }).startViewTransition;
    };
    doc.startViewTransition = once;
    queueMicrotask(() => {
      restore();
      resolve(null);
    });
  });
}

interface Begun {
  /** Call once the new page is rendered, before it's captured. */
  rendered(): void;
  /** The transition this set up, or null when none started after all. */
  attach(transition: ViewTransition | null): void;
}

/** Sets up the transition about to start: its type, and the sample's name. */
function begin(type: ViewTransitionType): Begun {
  const id = ++running;
  const root = document.documentElement;
  root.dataset.vtType = type;
  // Whatever an earlier transition left named would share the name with
  // this one's, and a duplicate name aborts a transition.
  unnameAll();
  const sample = type === "enter" ? sampleOnScreen() : null;
  if (sample) name(sample);

  let done = false;
  const finish = () => {
    done = true;
    // A newer transition owns the names and the type by now.
    if (running !== id) return;
    unnameAll();
    delete root.dataset.vtType;
  };

  return {
    // Inside the transition's update the old page is captured and the new
    // one not yet: only the new element may carry the name now.
    rendered() {
      if (done) return;
      done = true;
      unnameAll();
      if (type === "enter") name(document.body);
    },
    attach(transition) {
      if (!transition) return finish();
      playing = transition;
      // A skipped transition (a newer one started, or skipTransition())
      // rejects `ready` with an AbortError, which is how it's meant to end,
      // not an error: its update still runs, and `finished` still settles.
      transition.ready.catch(() => undefined);
      transition.updateCallbackDone.catch(() => undefined);
      transition.finished
        .catch(() => undefined)
        .then(() => {
          if (playing === transition) playing = null;
          finish();
        });
    },
  };
}

/**
 * `types` for the router's `defaultViewTransition`: the type for this
 * navigation, or false for none.
 */
export function viewTransitionTypes({
  fromLocation,
  toLocation,
}: {
  fromLocation?: ParsedLocation;
  toLocation: ParsedLocation;
}): string[] | false {
  install();
  // A newer navigation: whatever the last one meant to do after its render
  // is moot.
  afterRender = null;
  const key = keyOf(toLocation);
  if (claimed.has(key)) {
    claimed.delete(key);
    return false;
  }
  const from = fromLocation ? placeOf(fromLocation) : undefined;
  const to = placeOf(toLocation);
  const type = typeFor(from, to);
  // One swipe, one navigation.
  swipedAt = Number.NEGATIVE_INFINITY;
  if (!type || !from) return false;
  if (type === "enter" && !sampleOnScreen()) return false;
  const begun = begin(type);
  afterRender = () => begun.rendered();
  void nextTransition().then((transition) => {
    begun.attach(transition);
    if (transition) keepRoutersScroll(transition);
  });
  return [type];
}

/** The router's transition whose window place is kept now. */
let keeping = 0;

/**
 * Keeps the window where the router put it, inside the transition's update,
 * until the transition ends. Safari on an iPhone scrolls the window itself, and
 * as a transition's new page shows it puts its own place back over the
 * router's. Nothing in the router or the platform orders the two, so a scroll
 * during the transition is undone here; a newer navigation's transition takes
 * over.
 */
function keepRoutersScroll(transition: ViewTransition): void {
  const id = ++keeping;
  let place: { left: number; top: number } | null = null;
  const putBack = () => {
    if (keeping !== id || !place) return;
    const { left, top } = place;
    if (scrollX !== left || scrollY !== top)
      scrollTo({ left, top, behavior: "instant" });
  };
  transition.updateCallbackDone.then(
    () => {
      if (keeping !== id) return;
      place = { left: scrollX, top: scrollY };
      addEventListener("scroll", putBack, { passive: true });
    },
    () => undefined,
  );
  void transition.finished
    .catch(() => undefined)
    .then(() => {
      removeEventListener("scroll", putBack);
      putBack();
      if (keeping === id) keeping = 0;
    });
}

/**
 * The router's `defaultViewTransition`: typed transitions where the browser
 * has them, none elsewhere (and none on the server, which never navigates).
 */
export function defaultViewTransition():
  | false
  | { types: typeof viewTransitionTypes } {
  if (!supportsTypedViewTransitions()) return false;
  install();
  return { types: viewTransitionTypes };
}

/**
 * Finishes each of the router's transitions once it has rendered the new
 * page: it tells `onResolved` inside the transition's update, after its
 * render and before the new page is captured.
 */
export function settleViewTransitions(router: AnyRouter): void {
  if (!supportsTypedViewTransitions()) return;
  router.subscribe("onResolved", () => {
    const finish = afterRender;
    afterRender = null;
    finish?.();
  });
}

// ---------- views that follow the history itself ----------

type HistoryLocation = AnyRouter["history"]["location"];

export interface HistoryFollower {
  subscribe(onChange: () => void): () => void;
  getSnapshot(): HistoryLocation;
}

const followers = new WeakMap<AnyRouter, HistoryFollower>();

/**
 * The history's location for a view that follows it directly rather than
 * through the router's matches (the scheduler's sidebar, so a click answers
 * before a route's chunk arrives). For `useSyncExternalStore`.
 *
 * A move inside one product that animates is shown by a transition started
 * here, in whose update the view renders its new place: waiting for the
 * router's would capture the new place as the old page too. The router's own
 * transition leaves these moves to this one. A move that arrives while an
 * earlier one is still waiting to render skips it. Leaving for another product,
 * the view holds its place until the router renders the next product,
 * instantly.
 */
export function historyFollower(router: AnyRouter): HistoryFollower {
  const known = followers.get(router);
  if (known) return known;
  const listeners = new Set<() => void>();
  let shown = router.history.location;
  /** Skips the transition started here whose update hasn't run yet. */
  let pending: (() => void) | null = null;
  const notify = () => {
    for (const listener of listeners) listener();
  };
  const productOf = (place: NavigationPlace) =>
    screenOf(place.pathname, place.search).product;

  router.history.subscribe(() => {
    const next = router.history.location;
    if (listeners.size === 0) {
      shown = next;
      return;
    }
    pending?.();
    pending = null;
    const from = placeOf(router.parseLocation(shown));
    const to = placeOf(router.parseLocation(next));
    if (productOf(from) !== productOf(to)) return;
    claim(keyOf(next));
    const undone = keyOf(next) === keyOf(shown);
    // Phones only: while a transition plays the page can't be hit (Chromium
    // sends every point to <html>, pointer-events or not), and a desktop's
    // calendar is clicked block after block. There the sidebar keeps its own
    // small slide, which never gets in a click's way.
    const type =
      !undone &&
      supportsTypedViewTransitions() &&
      window.matchMedia(PHONE_QUERY).matches
        ? typeFor(from, to)
        : null;
    // One swipe, one navigation.
    swipedAt = Number.NEGATIVE_INFINITY;
    if (undone) {
      // Back to where the view still is (a move undone before it showed).
      shown = next;
      return;
    }
    if (!type) {
      shown = next;
      notify();
      return;
    }
    install();
    const begun = begin(type);
    let skipped = false;
    // Nothing waits for the router: once a view's chunk is here the new
    // place renders whole; the first time, its skeleton pushes in.
    const transition = (
      document as DocumentWithTransitions
    ).startViewTransition?.({
      update: () => {
        if (skipped) return;
        pending = null;
        shown = router.history.location;
        flushSync(notify);
        begun.rendered();
      },
      types: [type],
    });
    begun.attach(transition ?? null);
    pending = () => {
      skipped = true;
      transition?.skipTransition();
    };
  });

  const follower: HistoryFollower = {
    subscribe(onChange) {
      // A view mounting again starts from where the history is now.
      if (listeners.size === 0) shown = router.history.location;
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    getSnapshot: () => (listeners.size === 0 ? router.history.location : shown),
  };
  followers.set(router, follower);
  return follower;
}
