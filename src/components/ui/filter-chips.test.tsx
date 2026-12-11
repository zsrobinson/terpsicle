import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { NO_FILTERS, type SearchFilters } from "~/core/search/filters";
import { FilterChips, filterPickWords } from "./filter-chips";

// A filter's chip says its label alone, on or off; its icon turns into the
// check while it's on, in the same box. How many picks it has is on the
// search's summary line (`filterPickWords`). So it holds no room for words
// or a check it isn't showing, and never changes size (RULES R-C).

function chip(name: string, filters: Partial<SearchFilters>) {
  const { unmount } = render(
    <FilterChips filters={{ ...NO_FILTERS, ...filters }} onChange={() => {}} />,
  );
  const button = screen.getByRole("button", { name });
  const seen = button.querySelector(":scope > :not([aria-hidden])");
  const unseen = [
    ...button.querySelectorAll(':scope > [aria-hidden="true"].invisible'),
  ].map((face) => face.textContent);
  return { button, seen: seen?.textContent, unseen, unmount };
}

describe("FilterChips' chips", () => {
  it("say their label alone, on or off, with picks in their name", () => {
    for (const [name, filters, words] of [
      ["Level", {}, "Level"],
      ["Level: 400s", { levels: [400] }, "Level"],
      ["Level: 300s, 400s", { levels: [400, 300] }, "Level"],
      ["Credits", {}, "Credits"],
      ["Credits: 5+", { credits: [5] }, "Credits"],
      ["Gen-eds: DSNS, DSHU", { genEds: ["DSHU", "DSNS"] }, "Gen-eds"],
      ["Open seats", { openSeats: true }, "Open"],
      ["Fits my schedule", {}, "Fits my schedule"],
    ] as const) {
      const { seen, unmount } = chip(name, filters);
      expect(seen, name).toBe(words);
      unmount();
    }
  });

  it("hold no room for what they don't show: one unseen copy, of their own words", () => {
    // The only unseen face is the "on" one (medium words), which is the
    // label the chip shows: no count, no pick, no extra check.
    for (const [name, filters, words] of [
      ["Level", {}, "Level"],
      ["Level: 400s", { levels: [400] }, "Level"],
      ["Gen-eds", {}, "Gen-eds"],
      ["Credits: 1, 3", { credits: [1, 3] }, "Credits"],
      ["Open seats", {}, "Open"],
    ] as const) {
      const { unseen, unmount } = chip(name, filters);
      expect(unseen, name).toEqual([words]);
      unmount();
    }
  });

  it("have an icon that the check takes the place of, in one box", () => {
    for (const [name, filters, on] of [
      ["Level", {}, false],
      ["Level: 400s", { levels: [400] }, true],
      ["Open seats", { openSeats: true }, true],
      ["Fits my schedule", {}, false],
    ] as const) {
      const { button, unmount } = chip(name, filters);
      const lead = button.querySelector(
        ":scope > :not([aria-hidden]) > [data-chip-check]",
      );
      expect(lead, name).toHaveAttribute("data-chip-check", on ? "on" : "off");
      expect(lead?.className, name).toContain("size-4");
      // Its icon and the check, stacked: lucide draws both as svgs.
      expect(lead?.querySelectorAll("svg"), name).toHaveLength(2);
      unmount();
    }
  });
});

describe("filterPickWords", () => {
  it("names every filter that's on in the chips' own words, for the summary line", () => {
    expect(filterPickWords(NO_FILTERS)).toEqual([]);
    expect(
      filterPickWords({
        ...NO_FILTERS,
        genEds: ["DSHU", "DSNS"],
        levels: [400, 100],
        credits: [5, 3],
        openSeats: true,
        fitsMyPlan: true,
      }),
    ).toEqual([
      "Fits my schedule",
      // In the menus' order, as the chips' names say them.
      "Gen-eds: DSNS, DSHU",
      "Credits: 3, 5+",
      "Open seats",
      "Level: 100s, 400s",
    ]);
    // Only the chips a product shows.
    expect(
      filterPickWords({ ...NO_FILTERS, credits: [3] }, ["gen-eds", "level"]),
    ).toEqual([]);
  });
});
