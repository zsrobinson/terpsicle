import { PLAN_VIEW_PATHS } from "./plan-location";
import { TAB_PATHS } from "./schedule-location";

// Which view transition a navigation gets (docs/decisions.md, "Motion
// through view transitions"; the iPhone plan §5). The router asks on every
// navigation (src/lib/view-transition.ts) and the CSS draws each type
// (src/styles/transitions.css):
//
//   push  on a phone, going deeper: a list row to its details, a room
//         from the list
//   pop   on a phone, coming back out: Back, or a link up to the place a
//         drill-in is over
//   enter at any width, from the marketing page into a product: the page's
//         sample of the app grows into the app
//
// and null means no transition at all, so the new page is simply there:
// every other navigation on a desktop, another product or another tab of one,
// anything under Reduce Motion, the first render, search params that stay
// on one screen (typing, chips, a drill-in's sub-tab), a replace (the app
// correcting its place, like `/schedule` restoring the saved view), and a
// Back the browser already animated (Safari's edge swipe). The owner
// prefers instant navigation to a cross-fade (docs/decisions.md,
// "Navigation is instant; only a phone's push and pop move").

export type ViewTransitionType = "push" | "pop" | "enter";

/** Where a navigation starts or ends, as the router's location has it. */
export interface NavigationPlace {
  pathname: string;
  search: Readonly<Record<string, unknown>>;
  /** The router's history index (`history.state.__TSR_index`). */
  index: number;
}

/** A screen: what a person would call one page of a product. */
export interface Screen {
  /** "schedule", "reviews", …; "" for the landing page. */
  product: string;
  /** 0 for a product's top or one of its rail tabs, 1 for a page under it
   * (a drill-in over another is 1 too; the history index orders them). */
  depth: number;
  /** Tells screens apart: the same key is the same screen. */
  key: string;
  /** The top-level screen a deeper one sits over. */
  base: string;
}

/** Paths that are tabs of their product rather than pages under it. */
const TOP_PATHS: ReadonlySet<string> = new Set([
  ...Object.values(TAB_PATHS),
  ...Object.values(PLAN_VIEW_PATHS),
]);

/** The rail tab a scheduler drill-in sits over when its URL names none. */
const DRILL_TABS: ReadonlyMap<string, keyof typeof TAB_PATHS> = new Map([
  ["result", "generate"],
  ["connection", "problems"],
  ["walk-settings", "problems"],
] as const);

/** What `enter` goes into: the five products, not sign-in or a reading page. */
const ENTERED: ReadonlySet<string> = new Set([
  "schedule",
  "reviews",
  "chat",
  "plan",
  "todo",
]);

/** Products whose every page is one of its tabs. */
const ALL_TABS: ReadonlySet<string> = new Set(["admin"]);

function text(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

export function screenOf(
  pathname: string,
  search: Readonly<Record<string, unknown>>,
): Screen {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const segments = path.split("/").filter(Boolean);
  const product = segments[0] ?? "";
  const top = `/${product}`;

  // Chat's room is a path, `/chat/<COURSE>/<room>` (V2.md §8.6,
  // ~/core/chat/room-paths). A `?message=` only scrolls the room to a
  // message, so it's the same screen.
  if (product === "chat") {
    const room = segments[1] ? segments.slice(1, 3).join("/") : null;
    return {
      product,
      depth: room ? 1 : 0,
      key: [top, room].filter(Boolean).join("#"),
      base: top,
    };
  }

  if (segments.length <= 1 || TOP_PATHS.has(path) || ALL_TABS.has(product))
    return { product, depth: 0, key: path, base: path };

  // A scheduler drill-in sits over the rail tab its `?tab=` names.
  let base = top;
  if (product === "schedule") {
    const tab = text(search.tab);
    const fallback = DRILL_TABS.get(segments[1] ?? "") ?? "courses";
    base =
      (TAB_PATHS as Record<string, string>)[tab ?? fallback] ??
      TAB_PATHS[fallback];
  }
  return { product, depth: 1, key: path, base };
}

export function viewTransitionType({
  from,
  to,
  reduceMotion,
  uaAnimated,
  phone,
}: {
  from: NavigationPlace | undefined;
  to: NavigationPlace;
  reduceMotion: boolean;
  /** The phone layout, where a push and a pop slide. */
  phone: boolean;
  /** The browser animated this navigation itself (an edge swipe Back). */
  uaAnimated: boolean;
}): ViewTransitionType | null {
  if (!from) return null;
  const a = screenOf(from.pathname, from.search);
  const b = screenOf(to.pathname, to.search);
  if (a.key === b.key) return null;
  // A replace: the app correcting where it is (a saved view restored, a
  // result gone after a reload), not somewhere a person went.
  if (to.index === from.index) return null;
  if (uaAnimated || reduceMotion) return null;
  // The one move between products that isn't instant: into the app, never
  // back out of it (docs/decisions.md, "The sample grows into the app").
  if (a.product === "" && ENTERED.has(b.product))
    return to.index > from.index ? "enter" : null;
  if (!phone) return null;
  // Another product, or another tab of one: instant.
  if (a.product !== b.product) return null;
  if (a.depth === 0 && b.depth === 0) return null;
  if (to.index < from.index) return "pop";
  if (b.depth < a.depth)
    // Up to the place this drill-in is over is Back; anywhere else is a
    // tab picked from inside it, which is instant.
    return b.depth === 0 && b.key !== a.base ? null : "pop";
  return "push";
}
