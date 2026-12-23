import { render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it } from "vitest";
import { useAccount } from "~/features/auth/account-store";
import { InRouter } from "~/ui/test-utils";
import { TooltipProvider } from "~/ui/tooltip";
import { currentStep } from "./screen";
import { Story } from "./story";

// The steps beside the sample mark the one whose sample is showing from the
// first paint: before any scroll, click or measure, and in the server's
// HTML. The hero's plain week is Schedule's sample, so Schedule is current.

const SELECTED = ["bg-hover-weak", "font-medium"];
const has = (el: Element, classes: string[]) => {
  const own = (el.getAttribute("class") ?? "").split(/\s+/);
  return classes.every((c) => own.includes(c));
};

beforeEach(() => {
  useAccount.setState({ status: "signed-out", user: null });
});

describe("the story's steps on first load", () => {
  it("count the hero's week as Schedule's step", () => {
    expect(currentStep(0)).toBe(1);
    expect(currentStep(3)).toBe(3);
  });

  it("mark exactly one step, Schedule, on the first render", () => {
    render(
      <TooltipProvider>
        <InRouter>
          <Story />
        </InRouter>
      </TooltipProvider>,
    );
    const steps = screen.getByRole("navigation", { name: "Steps" });
    const buttons = within(steps).getAllByRole("button");
    expect(buttons).toHaveLength(5);
    const current = buttons.filter(
      (b) => b.getAttribute("aria-pressed") === "true",
    );
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveAccessibleName("Schedule");
    expect(buttons.filter((b) => has(b, SELECTED))).toEqual(current);
  });

  it("mark Schedule in the server's HTML", () => {
    const html = renderToString(
      <TooltipProvider>
        <InRouter>
          <Story />
        </InRouter>
      </TooltipProvider>,
    );
    const doc = new DOMParser().parseFromString(html, "text/html");
    const buttons = [...doc.querySelectorAll('nav[aria-label="Steps"] button')];
    expect(buttons).toHaveLength(5);
    const current = buttons.filter(
      (b) => b.getAttribute("aria-pressed") === "true",
    );
    expect(current).toHaveLength(1);
    expect(current[0]?.textContent).toBe("Schedule");
    expect(buttons.filter((b) => has(b, SELECTED))).toEqual(current);
  });
});
