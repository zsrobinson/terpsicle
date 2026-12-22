import { z } from "zod";
import { PlanTabSchema } from "~/core/schema/plan-url";
import { RailTabSchema } from "~/core/schema/primitives";
import { PLAN_VIEW_PATHS } from "./plan-location";
import type { HuedProduct } from "./product";
import { SCHEDULE_PATH } from "./routing";
import { TAB_PATHS } from "./schedule-location";

// Where a product's tab takes you: back to the last place you were in that
// product, its filters and scroll with it, as Schedule's always has
// (docs/decisions.md, "A product's tab returns to where you were"). The
// router's own scroll restoration does the scrolling: an entry a tab opens
// carries the key its place's scroll was saved under, so the router finds it.

/** A product's last place: its page, its search params, and its scroll's key. */
export interface Place {
  readonly pathname: string;
  readonly search: Readonly<Record<string, unknown>>;
  /** The page as the router writes it: path, search and hash. */
  readonly href: string;
  /** What the router saved its scroll under (`scrollKeyOf`). */
  readonly key: string;
}

/** What the router keeps in an entry's state that this reads. */
const EntryStateSchema = z
  .object({
    __TSR_key: z.string().optional().catch(undefined),
    place: z.string().optional().catch(undefined),
    placeAt: z.string().optional().catch(undefined),
  })
  .catch({});

/**
 * The key the router saves and restores a location's scroll under: the
 * place a tab returned to, while the entry is still at it, else the entry's
 * own (the router's default). Another page pushed after it, which may carry
 * the state on, is at another address and has its own.
 */
export function scrollKeyOf(location: {
  href: string;
  state: unknown;
}): string {
  const state = EntryStateSchema.parse(location.state);
  if (state.place && state.placeAt === location.href) return state.place;
  return state.__TSR_key || location.href;
}

/** The state a tab's entry carries, so the router restores the place's scroll. */
export function placeState(place: Place): { place: string; placeAt: string } {
  return { place: place.key, placeAt: place.href };
}

/** The params every scheduler view keeps (`ScheduleSearchSchema`). */
const SCHEDULE_SHARED = ["term", "planId", "plan", "demo"] as const;

/** What Plan opens over one of its views: a course, or a credit. */
const PLAN_OVER_VIEW = ["tab", "course", "credit"] as const;

/**
 * A product's own page, for its tab tapped while you're in it: the product's
 * root; in Schedule the rail tab you're over with no drill-in open, its term
 * and plan kept; in Plan the view you're over (Progress, Search, …) with no
 * course or credit open over it, its filters kept. Null when you're there
 * already: the tab scrolls to the top instead.
 */
export function topLevelOf(
  product: HuedProduct,
  pathname: string,
  search: Readonly<Record<string, unknown>>,
): { pathname: string; search: Record<string, unknown> } | null {
  if (product === "plan") return planTopLevel(pathname, search);
  if (product !== "schedule") {
    const root = `/${product}`;
    return pathname === root && Object.keys(search).length === 0
      ? null
      : { pathname: root, search: {} };
  }
  const tabs: readonly string[] = Object.values(TAB_PATHS);
  if (pathname === SCHEDULE_PATH || tabs.includes(pathname)) return null;
  const tab = RailTabSchema.catch("courses").parse(search.tab);
  const kept: Record<string, unknown> = {};
  for (const name of SCHEDULE_SHARED)
    if (search[name] !== undefined) kept[name] = search[name];
  return { pathname: TAB_PATHS[tab], search: kept };
}

function planTopLevel(
  pathname: string,
  search: Readonly<Record<string, unknown>>,
): { pathname: string; search: Record<string, unknown> } | null {
  const views: readonly string[] = Object.values(PLAN_VIEW_PATHS);
  const open = PLAN_OVER_VIEW.some((name) => search[name] !== undefined);
  const onView = views.includes(pathname);
  if (onView && !open) return null;
  const kept: Record<string, unknown> = { ...search };
  for (const name of PLAN_OVER_VIEW) delete kept[name];
  if (onView) return { pathname, search: kept };
  // A course's drill-in (`/plan/course/CMSC351?tab=search`): the view under it.
  const tab = PlanTabSchema.catch("progress").parse(search.tab);
  return { pathname: PLAN_VIEW_PATHS[tab], search: kept };
}
