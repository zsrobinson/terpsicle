import type { AnyRouter, ParsedLocation } from "@tanstack/react-router";
import { beforeEach, describe, expect, it } from "vitest";
import { rememberPlaces, useLastPlaces } from "./last-places";

function at(href: string, key: string): ParsedLocation {
  const url = new URL(href, "https://terpsicle.test");
  return {
    href,
    pathname: url.pathname,
    search: Object.fromEntries(url.searchParams),
    searchStr: url.search,
    hash: "",
    state: { __TSR_key: key },
  } as unknown as ParsedLocation;
}

/** A router that starts at `first` and lands where `land` says. */
function fakeRouter(first: ParsedLocation) {
  let listener: ((event: { toLocation: ParsedLocation }) => void) | null = null;
  const router = {
    latestLocation: first,
    // Every address a route of its own but the missing ones.
    getMatchedRoutes: (pathname: string) => [
      [],
      {},
      { fullPath: pathname.endsWith("/nowhere") ? "/$" : pathname },
    ],
    subscribe: (_event: string, fn: typeof listener) => {
      listener = fn;
      return () => {
        listener = null;
      };
    },
  } as unknown as AnyRouter;
  return {
    router,
    land: (to: ParsedLocation) => listener?.({ toLocation: to }),
  };
}

beforeEach(() => useLastPlaces.setState({ places: {} }));

describe("rememberPlaces", () => {
  it("keeps each product's last place, the page it started on too", () => {
    const { router, land } = fakeRouter(at("/reviews/demo?term=202601", "k1"));
    const stop = rememberPlaces(router);
    expect(useLastPlaces.getState().places.reviews).toEqual({
      pathname: "/reviews/demo",
      search: { term: "202601" },
      href: "/reviews/demo?term=202601",
      key: "k1",
    });
    land(at("/todo", "k2"));
    land(at("/plan", "k3"));
    const { places } = useLastPlaces.getState();
    expect(places.reviews?.key).toBe("k1");
    expect(places.todo?.pathname).toBe("/todo");
    expect(places.plan?.key).toBe("k3");
    stop();
  });

  it("keeps no missing page as a product's place", () => {
    const { router, land } = fakeRouter(at("/schedule/courses", "k1"));
    const stop = rememberPlaces(router);
    land(at("/schedule/nowhere", "k2"));
    expect(useLastPlaces.getState().places.schedule?.key).toBe("k1");
    stop();
  });

  it("keeps nothing for a page of no product's", () => {
    const { router, land } = fakeRouter(at("/home", "k1"));
    const stop = rememberPlaces(router);
    land(at("/settings", "k2"));
    expect(useLastPlaces.getState().places).toEqual({});
    stop();
  });
});
