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
  it("say the pick when there's one, and how many when there are more", () => {
    for (const [name, filters, words] of [
      ["Level", {}, "Level"],
      ["Level: 400", { levels: [400] }, "Level 400"],
      ["Level: 300, 400", { levels: [400, 300] }, "Level · 2"],
      ["Gen-eds: DSHU", { genEds: ["DSHU"] }, "Gen-eds DSHU"],
      ["Credits: 5+", { credits: [5] }, "Credits 5+"],
      ["Credits: 1, 3", { credits: [1, 3] }, "Credits · 2"],
    ] as const) {
      const { seen, unmount } = chip(name, filters);
      expect(seen, name).toBe(words);
      unmount();
    }
  });

  it("lay out every face they can show, so a pick never resizes them", () => {
    const { unseen } = chip("Level", {});
    for (const n of [100, 400, 800]) expect(unseen).toContain(`Level ${n}`);
    expect(unseen).toContain("Level · 8");
  });
});
