import { screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { MarketingFooter } from "~/features/marketing/frame";
import { renderInRouter } from "~/ui/test-utils";
import { AgentsPage } from "./agents-page";
import { PrivacyPage } from "./privacy-page";
import { TermsPage } from "./terms-page";

// A term is a semester, so the page at /terms is "Terms of use" wherever
// it's named, never "Terms" alone (CONTEXT.md, "Terms of use").

describe("Terms of use", () => {
  it("is the page's title", async () => {
    renderInRouter(<TermsPage />);
    expect(
      await screen.findByRole("heading", { name: "Terms of use", level: 1 }),
    ).toBeInTheDocument();
  });

  it.each<[string, ReactElement]>([
    ["the privacy page", <PrivacyPage key="privacy" />],
    ["the AI agents page", <AgentsPage key="agents" />],
    ["the marketing page's footer", <MarketingFooter key="marketing" />],
  ])("is what every link to it says on %s", async (_, ui) => {
    renderInRouter(ui);
    const links = (await screen.findAllByRole("link")).filter(
      (link) => link.getAttribute("href") === "/terms",
    );
    expect(links.length).toBeGreaterThan(0);
    for (const link of links)
      expect(link).toHaveAccessibleName(/^terms of use$/i);
  });
});
