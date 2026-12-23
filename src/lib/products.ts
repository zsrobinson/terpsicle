import { type Place, placeState, SCHEDULE_PATH } from "~/core/routing";
import { PLANETTERP_HOME } from "~/core/schema";
import type { MarkId } from "./brand/marks";

// The products (docs/V2.md §1, docs/V3.md §1.2), in color order, for the product menu and the pages
// around the scheduler. One origin: each is a path. A link from one product
// into another says what you'll see ("View reviews"), never "Open in Reviews".

// Plan joins the menus when it launches (PLAN_ENABLED, docs/V3.md §8):
// `listedProducts` below.
export type ProductId = Exclude<MarkId, "umbrella">;

export const PRODUCTS = [
  {
    id: "schedule",
    to: SCHEDULE_PATH,
    label: "Schedule",
    hint: "Build your week of classes",
    view: "View schedule",
  },
  {
    id: "reviews",
    to: "/reviews",
    label: "Reviews",
    hint: "Courses and instructors",
    view: "View reviews",
    // While our Reviews pages are off (REVIEWS_PAGES_ENABLED), the purple
    // tab keeps its place among the five and opens PlanetTerp instead.
    outside: {
      href: PLANETTERP_HOME,
      hint: "On PlanetTerp",
      tooltip: "Reviews on PlanetTerp. Opens in a new tab.",
    },
  },
  {
    id: "chat",
    to: "/chat",
    label: "Chat",
    hint: "Talk with your classmates",
    view: "View chat",
  },
  {
    id: "plan",
    to: "/plan",
    label: "Plan",
    hint: "Your four years, semester by semester",
    view: "View four-year plan",
  },
  {
    id: "todo",
    to: "/todo",
    label: "Todo",
    hint: "Deadlines and exams from ELMS",
    view: "View todos",
  },
] as const satisfies readonly {
  id: ProductId;
  to: string;
  label: string;
  hint: string;
  view: string;
  /** Another site that stands in for the product while it's off here. */
  outside?: { href: string; hint: string; tooltip: string };
}[];

export type Product = (typeof PRODUCTS)[number];

/**
 * The products to list: Plan only once PLAN_ENABLED is on (docs/V3.md §8),
 * or while you're in it, so the page you're on is always named.
 */
export function listedProducts(
  flags: { plan: boolean },
  current: ProductId | null,
): readonly Product[] {
  return PRODUCTS.filter(
    (p) => p.id !== "plan" || flags.plan || current === "plan",
  );
}

/**
 * A tab's search params when it opens a page afresh. Todo keeps the
 * `course` of the page you're on through a link that doesn't name it
 * (src/routes/_app/todo.index.tsx), so a tab names it, as nothing.
 */
export const AFRESH: Readonly<Record<string, unknown>> = { course: undefined };

/**
 * Where a product's tab goes: its own page, or, from another product, the
 * last place you were in it (`place`, ~/lib/last-places), its filters and
 * scroll with it. Reviews is one too, our pages on or off: off, `/reviews`
 * is the thin page in the frame, whose rows lead to PlanetTerp (the owner,
 * Dec 9: "Make Reviews a thin page inside Terpsicle"), so no tab leaves the
 * app.
 */
export function productLink(
  product: Product,
  _flags: { reviewsPages: boolean },
  current: ProductId | null,
  place?: Place,
):
  | {
      href: string;
      outside: false;
      /** The place's search params, or none: a tab opens its page afresh. */
      search: Record<string, unknown>;
      /** The entry's state, so the router restores the place's scroll. */
      state?: Record<string, string>;
    }
  | {
      href: string;
      outside: true;
      hint: string;
      tooltip: string;
    } {
  if (!place || product.id === current)
    return { href: product.to, outside: false, search: { ...AFRESH } };
  return {
    href: place.pathname,
    outside: false,
    search: { ...AFRESH, ...place.search },
    state: placeState(place),
  };
}
