import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { combinedRatingWords, combineRatings } from "~/core/reviews";
import { MOBILE_QUERY } from "~/hooks/use-media-query";
import { TooltipProvider } from "~/ui/tooltip";
import { CombinedRatingBadge } from "./rating";

const combined = combineRatings([
  { source: "planetterp", rating: 3.2, reviewCount: 140 },
  { source: "terpsicle", rating: 4, reviewCount: 2 },
]);

function screenIs(phone: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: phone && query === MOBILE_QUERY,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
    })),
  );
}

function badge(about?: string) {
  render(
    <TooltipProvider delayDuration={0}>
      <CombinedRatingBadge combined={combined} about={about} />
    </TooltipProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("CombinedRatingBadge", () => {
  it("on a phone, opens its math in a sheet where it stands on its own", async () => {
    screenIs(true);
    badge("Keiko Ashdown");
    const words = combinedRatingWords(combined);
    await userEvent.setup().click(screen.getByRole("button", { name: words }));
    const sheet = await screen.findByRole("dialog", {
      name: "Keiko Ashdown's rating",
    });
    expect(within(sheet).getByText(words)).toBeVisible();
  });

  it("on a desktop, keeps the math in its tooltip, with no sheet", async () => {
    screenIs(false);
    badge("Keiko Ashdown");
    await userEvent
      .setup()
      .click(
        screen.getByRole("button", { name: combinedRatingWords(combined) }),
      );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("is plain text inside another control's row, never a nested button", () => {
    screenIs(true);
    badge();
    expect(screen.queryByRole("button")).toBeNull();
    // The math is still read out in full.
    expect(screen.getByText(combinedRatingWords(combined))).toBeInTheDocument();
  });
});
