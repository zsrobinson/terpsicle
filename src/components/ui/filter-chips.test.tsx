import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { NO_FILTERS, type SearchFilters } from "~/core/search/filters";
import { FilterChips } from "./filter-chips";

// A filter's chip says what it's narrowing to: the pick when there's one,
// how many when there are more, and never changes size doing it (RULES R-C).

function chip(name: string, filters: Partial<SearchFilters>) {
  const { unmount } = render(
    <FilterChips filters={{ ...NO_FILTERS, ...filters }} onChange={() => {}} />,
  );
  const button = screen.getByRole("button", { name });
  const seen = button.querySelector(":scope > :not([aria-hidden])");
  const unseen = [
    ...button.querySelectorAll(':scope > [aria-hidden="true"].invisible'),
  ].map((face) => face.textContent);
  return { seen: seen?.textContent, unseen, unmount };
}

describe("FilterChips' pick-many chips", () => {
  it("name the pick only when every pick is short, and count otherwise", () => {
    for (const [name, filters, words] of [
      ["Level", {}, "Level"],
      ["Level: 400s", { levels: [400] }, "Level 400s"],
      ["Level: 300s, 400s", { levels: [400, 300] }, "Level 2"],
      ["Credits: 3", { credits: [3] }, "Credits 3"],
      ["Credits: 5+", { credits: [5] }, "Credits 5+"],
      ["Credits: 1, 3", { credits: [1, 3] }, "Credits 2"],
      // A gen-ed's code is no plain word, so its chip counts even one.
      ["Gen-eds", {}, "Gen-eds"],
      ["Gen-eds: DSHU", { genEds: ["DSHU"] }, "Gen-eds 1"],
      ["Gen-eds: DSNS, DSHU", { genEds: ["DSHU", "DSNS"] }, "Gen-eds 2"],
    ] as const) {
      const { seen, unmount } = chip(name, filters);
      expect(seen, name).toBe(words);
      unmount();
    }
  });

  it("reserve only the faces they can show, so a pick never resizes them", () => {
    const level = chip("Level", {});
    expect(level.unseen).toEqual([
      "Level",
      ...[100, 200, 300, 400, 500, 600, 700, 800].map((n) => `Level ${n}s`),
      "Level 8",
    ]);
    level.unmount();
    const credits = chip("Credits", {});
    expect(credits.unseen).toEqual([
      "Credits",
      "Credits 1",
      "Credits 2",
      "Credits 3",
      "Credits 4",
      "Credits 5+",
      "Credits 5",
    ]);
    credits.unmount();
    // No gen-ed's code, only the largest count: two digits, as wide as one.
    const genEds = chip("Gen-eds", {});
    expect(genEds.unseen).toEqual(["Gen-eds", "Gen-eds 13"]);
    genEds.unmount();
  });
});
