import { type AnyRouter, useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import { TAB_PATHS } from "~/core/routing/schedule-location";
import type { TermId } from "~/core/schema";
import {
  ScheduleSearchSchema,
  SearchTabSearchSchema,
} from "~/core/schema/schedule-url";
import { NO_FILTERS, type SearchFilters } from "~/core/search/filters";
import type { SearchSort } from "~/core/search/sort";
import { filtersFromParams, sameFilters } from "~/core/search/url";
import {
  currentView,
  dropLastEntry,
  goTo,
} from "~/features/schedule/schedule-nav";
import { routeAt } from "~/features/schedule/schedule-view";
import { readActiveTermId } from "~/state/hooks";
import { useSearchStore } from "./search-store";

// Search's text and chips in its URL (`/schedule/search?q=cmsc&openSeats=1`),
// so a reload, a copied link and Back land on the same search. Typing
// replaces the entry, so Back skips every keystroke; a chip pushes one, so
// Back undoes it, and a menu's picks are one entry, however many
// (src/features/schedule/README.md, "URL state").

/** Writes the open term's search to the URL, while Search is on screen. */
function write(termId: TermId, replace: boolean): void {
  const here = currentView();
  if (here.tab !== "search" || here.drill || termId !== readActiveTermId())
    return;
  goTo({ tab: "search", drill: null }, { replace });
}

/** Typing in the box. */
export function typeQuery(termId: TermId, query: string): void {
  useSearchStore.getState().setQuery(termId, query);
  write(termId, true);
}

/**
 * A filter chip, or clearing them: a place Back returns from. `more` is
 * another pick in the same visit to a menu, which Back undoes with the first.
 * False when the filters were already these, so nothing was written.
 */
export function pickFilters(
  termId: TermId,
  filters: SearchFilters,
  { more = false }: { more?: boolean } = {},
): boolean {
  const before = useSearchStore.getState().byTerm[termId]?.filters;
  if (before && sameFilters(before, filters)) return false;
  useSearchStore.getState().setFilters(termId, filters);
  write(termId, more);
  return true;
}

/**
 * A visit to a filter menu that pushed an entry has ended. If its picks came
 * back to the filters it began with, the entry says what the one before it
 * does, and Back there would seem to do nothing: it goes. Call it once the
 * menu has closed, so a sheet's own hold on Back (~/ui/use-back-closes) has
 * let go.
 */
export function endFilterVisit(termId: TermId, began: SearchFilters): void {
  const now = useSearchStore.getState().byTerm[termId]?.filters;
  if (now && sameFilters(now, began)) dropLastEntry();
}

/** The results' order: a place Back returns from, like a chip. */
export function pickSort(termId: TermId, sort: SearchSort): void {
  if ((useSearchStore.getState().byTerm[termId]?.sort ?? "relevance") === sort)
    return;
  useSearchStore.getState().setSort(termId, sort);
  write(termId, false);
}

/** The address asks Search for something (words or a chip), not just for Search. */
export function asksSearch(router: AnyRouter): boolean {
  const { pathname, search } = router.history.location;
  if (routeAt(router, pathname).path !== TAB_PATHS.search) return false;
  const params = SearchTabSearchSchema.parse(
    router.options.parseSearch(search),
  );
  return (
    (params.q ?? "").trim() !== "" ||
    !sameFilters(filtersFromParams(params), NO_FILTERS)
  );
}

/**
 * Puts the box and chips where the URL says: when Search opens on a URL
 * (a reload, a link), and on Back and Forward. The app's own moves already
 * say the same thing, so pushes and replaces are left alone.
 */
export function useSearchFromUrl(termId: TermId | null): void {
  const router = useRouter();
  useEffect(() => {
    const adopt = () => {
      const { pathname, search } = router.history.location;
      if (routeAt(router, pathname).path !== TAB_PATHS.search) return;
      const raw = router.options.parseSearch(search);
      const term = ScheduleSearchSchema.parse(raw).term ?? termId;
      if (!term) return;
      const params = SearchTabSearchSchema.parse(raw);
      const query = params.q ?? "";
      const filters = filtersFromParams(params);
      const sort = params.sort ?? "relevance";
      const store = useSearchStore.getState();
      const now = store.byTerm[term];
      if (
        now?.query === query &&
        now.sort === sort &&
        sameFilters(now.filters, filters)
      )
        return;
      useSearchStore.setState({
        byTerm: { ...store.byTerm, [term]: { query, filters, sort } },
      });
    };
    adopt();
    return router.history.subscribe(
      ({ action }: { action: { type: string } }) => {
        if (action.type !== "PUSH" && action.type !== "REPLACE") adopt();
      },
    );
  }, [router, termId]);
}
