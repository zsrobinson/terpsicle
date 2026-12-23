import { describe, expect, it } from "vitest";
import { listedProducts, PRODUCTS, productLink } from "./products";

describe("listedProducts", () => {
  const ids = (plan: boolean, current: Parameters<typeof listedProducts>[1]) =>
    listedProducts({ plan }, current).map((p) => p.id);

  it("keeps the color order", () => {
    expect(PRODUCTS.map((p) => p.id)).toEqual([
      "schedule",
      "reviews",
      "chat",
      "plan",
      "todo",
    ]);
  });

  it("lists Plan once PLAN_ENABLED is on, or while you're in it", () => {
    expect(ids(false, "schedule")).toEqual([
      "schedule",
      "reviews",
      "chat",
      "todo",
    ]);
    expect(ids(false, null)).not.toContain("plan");
    expect(ids(false, "plan")).toContain("plan");
    expect(ids(true, null)).toContain("plan");
  });
});

describe("productLink", () => {
  const reviews = PRODUCTS[1];

  it("keeps the purple tab in the app while our Reviews pages are off: the thin page (the owner, Dec 9)", () => {
    expect(productLink(reviews, { reviewsPages: false }, "schedule")).toEqual({
      href: "/reviews",
      outside: false,
      search: {},
    });
  });

  it("keeps our own pages when they're on, and the page you're on", () => {
    expect(productLink(reviews, { reviewsPages: true }, null)).toEqual({
      href: "/reviews",
      outside: false,
      search: {},
    });
    expect(productLink(reviews, { reviewsPages: false }, "reviews")).toEqual({
      href: "/reviews",
      outside: false,
      search: {},
    });
  });

  it("never sends another product away", () => {
    for (const p of PRODUCTS.filter((p) => p.id !== "reviews"))
      expect(productLink(p, { reviewsPages: false }, null)).toEqual({
        href: p.to,
        outside: false,
        search: {},
      });
  });

  const place = {
    pathname: "/reviews/demo",
    search: { term: "202601" },
    href: "/reviews/demo?term=202601",
    key: "k7",
  };

  it("returns from another product to its last place, with the key its scroll was saved under", () => {
    expect(productLink(reviews, { reviewsPages: true }, "todo", place)).toEqual(
      {
        href: "/reviews/demo",
        outside: false,
        search: { term: "202601" },
        state: { place: "k7", placeAt: "/reviews/demo?term=202601" },
      },
    );
  });

  it("opens the product you're in at its own page", () => {
    expect(
      productLink(reviews, { reviewsPages: true }, "reviews", place),
    ).toEqual({ href: "/reviews", outside: false, search: {} });
  });
});
