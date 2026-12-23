import type { AnyRouter, ParsedLocation } from "@tanstack/react-router";
import { create } from "zustand";
import {
  type HuedProduct,
  type Place,
  productAt,
  scrollKeyOf,
} from "~/core/routing";

// Each product's last place in this visit, for its tab (~/core/routing's
// `Place`; docs/decisions.md, "A product's tab returns to where you were").
// Only the session's: a new visit starts each product at its own page, and
// Schedule at what it saved (SPEC §3.13).

type Places = Partial<Record<HuedProduct, Place>>;

export const useLastPlaces = create<{ places: Places }>(() => ({
  places: {},
}));

/**
 * Records where each product was last, as the router lands: the page it
 * starts on too, which a server-drawn page hydrates without resolving.
 */
export function rememberPlaces(router: AnyRouter): () => void {
  remember(router, router.latestLocation);
  return router.subscribe("onResolved", ({ toLocation }) =>
    remember(router, toLocation),
  );
}

/**
 * The route every address no other route has (src/routes/_app/$.tsx): a missing
 * page under a product's path is no place to come back to.
 */
const MISSING = "/$";

function remember(router: AnyRouter, location: ParsedLocation): void {
  const product = productAt(location.pathname);
  if (!product) return;
  const [, , found] = router.getMatchedRoutes(location.pathname);
  if (!found || found.fullPath === MISSING) return;
  const place: Place = {
    pathname: location.pathname,
    search: location.search as Record<string, unknown>,
    href: location.href,
    key: scrollKeyOf(location),
  };
  useLastPlaces.setState((s) => ({
    places: { ...s.places, [product]: place },
  }));
}
