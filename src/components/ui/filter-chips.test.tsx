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
  it("say their label alone, or their label and how many: one rule for all", () => {
    for (const [name, filters, words] of [
      ["Level", {}, "Level"],
      ["Level: 400s", { levels: [400] }, "Level 1"],
      ["Level: 300s, 400s", { levels: [400, 300] }, "Level 2"],
      ["Credits", {}, "Credits"],
      ["Credits: 3", { credits: [3] }, "Credits 1"],
      ["Credits: 5+", { credits: [5] }, "Credits 1"],
      ["Credits: 1, 3", { credits: [1, 3] }, "Credits 2"],
      ["Gen-eds", {}, "Gen-eds"],
      ["Gen-eds: DSHU", { genEds: ["DSHU"] }, "Gen-eds 1"],
      ["Gen-eds: DSNS, DSHU", { genEds: ["DSHU", "DSNS"] }, "Gen-eds 2"],
    ] as const) {
      const { seen, unmount } = chip(name, filters);
      expect(seen, name).toBe(words);
      unmount();
    }
  });

  it("hug their words: only the on face at one digit is reserved", () => {
    // Off, on and one to nine picks are one width (RULES R-C), and no pick
    // it could name, nor a two-digit count, holds room it doesn't show.
    for (const [label, filters] of [
      ["Level", {}],
      ["Level: 400s", { levels: [400] }],
      ["Credits", {}],
      ["Credits: 1, 3", { credits: [1, 3] }],
      ["Gen-eds", {}],
      ["Gen-eds: DSHU", { genEds: ["DSHU"] }],
    ] as const) {
      const { unseen, unmount } = chip(label, filters);
      const base = label.split(":")[0];
      const words =
        filters === undefined || Object.keys(filters).length === 0
          ? base
          : `${base} ${Object.values(filters)[0]?.length}`;
      expect(unseen, label).toEqual([words, `${base} 0`]);
      unmount();
    }
  });
});
