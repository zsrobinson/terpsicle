import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { NO_FILTERS, type SearchFilters } from "~/core/search/filters";
import { FilterChips } from "./filter-chips";

// A filter's chip says its label while off and what it picked while on
// ("400s", "300s, 400s", "3 levels"; the owner, review round 11); its icon
// turns into the check while it's on, in the same box. It holds no room
// for words or a check it isn't showing (RULES C1, R-C).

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
  it("say their label while off and their picks while on, with picks in their name", () => {
    for (const [name, filters, words] of [
      ["Level", {}, "Level"],
      ["Level: 400s", { levels: [400] }, "400s"],
      ["Level: 300s, 400s", { levels: [400, 300] }, "300s, 400s"],
      ["Level: 100s, 200s, 400s", { levels: [400, 100, 200] }, "3 levels"],
      ["Credits", {}, "Credits"],
      ["Credits: 1", { credits: [1] }, "1 credit"],
      ["Credits: 5+", { credits: [5] }, "5+ credits"],
      ["Credits: 3, 4", { credits: [4, 3] }, "3, 4 credits"],
      ["Credits: 1, 2, 3", { credits: [1, 2, 3] }, "3 credit counts"],
      ["Gen-eds: DSNS", { genEds: ["DSNS"] }, "DSNS"],
      ["Gen-eds: DSNS, DSHU", { genEds: ["DSHU", "DSNS"] }, "DSNS, DSHU"],
      [
        "Gen-eds: DSNL, DSNS, DSHU",
        { genEds: ["DSHU", "DSNS", "DSNL"] },
        "3 gen-eds",
      ],
      ["Open seats", { openSeats: true }, "Open"],
      // Its whole words, and the short ones a narrow panel shows instead.
      ["Fits my schedule", {}, "Fits my scheduleFits"],
    ] as const) {
      const { seen, unmount } = chip(name, filters);
      expect(seen, name).toBe(words);
      unmount();
    }
  });

  it("hold no room for what they don't show: one unseen copy, of their own words", () => {
    // The only unseen face is the "on" one (medium words), of the words
    // the chip shows: no room for another pick, no extra check.
    for (const [name, filters, words] of [
      ["Level", {}, "Level"],
      ["Level: 400s", { levels: [400] }, "400s"],
      ["Gen-eds", {}, "Gen-eds"],
      ["Credits: 1, 3", { credits: [1, 3] }, "1, 3 credits"],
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
