import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { combinedRatingWords, combineRatings } from "~/core/reviews";
import { TooltipProvider } from "~/ui/tooltip";
import { CombinedRatingBadge } from "./rating";

it("a row's rating is plain text, its math still read out in full", () => {
  const combined = combineRatings([
    { source: "planetterp", rating: 3.2, reviewCount: 140 },
    { source: "terpsicle", rating: 4, reviewCount: 2 },
  ]);
  render(
    <TooltipProvider delayDuration={0}>
      <CombinedRatingBadge combined={combined} />
    </TooltipProvider>,
  );
  // Its row is a link: never a button in one.
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.getByText(combinedRatingWords(combined))).toBeInTheDocument();
});
