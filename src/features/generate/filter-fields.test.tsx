import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_MUST_HAVES,
  type FilterCount,
  type Relaxable,
} from "~/core/schema";
import { aGeneratedPlan } from "~/fixtures";
import { TooltipProvider } from "~/ui/tooltip";
import { FilterFields, PreferSetting } from "./filter-fields";

// Generate's settings (PRODUCT-MODEL /schedule/generate): three filters,
// More filters for the rest, one Prefer select. Each control's card (the
// owner, 2026-10-05: "hovering should display more information, like that
// histogram thing"): what the plans look like on what it ranks or filters by.

const plans = [
  // Best first: no gaps, then two with about two hours, one with four.
  aGeneratedPlan({ id: "a", breakdown: { compact: 1 } }),
  aGeneratedPlan({ id: "b", breakdown: { compact: 1 - 120 / 1200 } }),
  aGeneratedPlan({ id: "c", breakdown: { compact: 1 - 120 / 1200 } }),
  aGeneratedPlan({ id: "d", breakdown: { compact: 1 - 240 / 1200 } }),
];

describe("Prefer's card", () => {
  it("chart how the plans spread out, with the top plan marked", async () => {
    render(
      <TooltipProvider delayDuration={0}>
        <PreferSetting
          rankBy={{ preset: "compact" }}
          onChange={() => {}}
          plans={plans}
        />
      </TooltipProvider>,
    );
    await userEvent.setup().tab();
    const card = await screen.findByRole("tooltip");
    expect(card).toHaveTextContent("Least idle time between classes first");
    expect(card).toHaveTextContent("Gaps between classes, a week");
    expect(card).toHaveTextContent("Your top schedule:No gaps");
    expect(card).toHaveTextContent("Ranks higher");
    const chart = within(card).getByRole("img");
    expect(chart).toHaveAccessibleName(
      /Under half an hour of gaps, 1 schedule; About 1 hour of gaps, 0 schedules; About 2 hours of gaps, 2 schedules; .*About 4 hours of gaps, 1 schedule/,
    );
    expect(card.querySelectorAll("[data-top]")).toHaveLength(1);
  });

  it("are plain tooltips before there are plans", async () => {
    render(
      <TooltipProvider delayDuration={0}>
        <PreferSetting rankBy={{ preset: "compact" }} onChange={() => {}} />
      </TooltipProvider>,
    );
    await userEvent.setup().tab();
    const tip = await screen.findByRole("tooltip");
    expect(within(tip).queryByRole("img")).toBeNull();
  });
});

describe("one of a thing", () => {
  const fields = (
    blockCount: number,
    removed: number,
    atLeast = false,
  ): ReactElement => (
    <TooltipProvider>
      <FilterFields
        mustHaves={{ ...DEFAULT_MUST_HAVES, earliestStart: 600 }}
        onChange={() => {}}
        blockCount={blockCount}
        counts={
          new Map<Relaxable, FilterCount>([
            [
              "earliest-start",
              { constraint: "earliest-start", removed, atLeast },
            ],
          ])
        }
        plans={plans}
      />
    </TooltipProvider>
  );

  it("is said of one schedule, and of one block", async () => {
    const view = render(fields(1, 1));
    expect(screen.getByText("Hides 1 schedule")).toBeVisible();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: /^More filters/ }));
    expect(
      await screen.findByRole("switch", { name: "Keep my block free" }),
    ).toBeInTheDocument();
    view.rerender(fields(2, 2));
    expect(screen.getByText("Hides 2 schedules")).toBeVisible();
    expect(
      screen.getByRole("switch", { name: "Keep my 2 blocks free" }),
    ).toBeInTheDocument();
    // One, and maybe more.
    view.rerender(fields(2, 1, true));
    expect(screen.getByText("Hides 1+ schedules")).toBeVisible();
  });
});

describe("the filters' cards", () => {
  const counts = new Map<Relaxable, FilterCount>([
    [
      "earliest-start",
      { constraint: "earliest-start", removed: 306, atLeast: false },
    ],
  ]);

  it("say what a filter that's on took out", async () => {
    render(
      <TooltipProvider delayDuration={0}>
        <FilterFields
          mustHaves={{ ...DEFAULT_MUST_HAVES, earliestStart: 600 }}
          onChange={() => {}}
          blockCount={0}
          counts={counts}
          found={918}
          plans={plans}
        />
      </TooltipProvider>,
    );
    await userEvent.setup().tab();
    const card = await screen.findByRole("tooltip");
    expect(card).toHaveTextContent("Hides 306 more schedules");
    expect(card).toHaveTextContent("Without it, 1,224 schedules");
    expect(within(card).getByRole("img")).toHaveAccessibleName(
      "Kept 918 schedules, hid 306",
    );
  });

  it("chart the plans on screen for a filter that's off", async () => {
    render(
      <TooltipProvider delayDuration={0}>
        <FilterFields
          mustHaves={DEFAULT_MUST_HAVES}
          onChange={() => {}}
          blockCount={0}
          counts={null}
          plans={[
            aGeneratedPlan({ stats: { firstClass: 9 * 60 } }),
            aGeneratedPlan({ stats: { firstClass: 11 * 60 } }),
          ]}
        />
      </TooltipProvider>,
    );
    await userEvent.setup().tab();
    const card = await screen.findByRole("tooltip");
    expect(card).toHaveTextContent("First class of the week");
    expect(within(card).getByRole("img")).toHaveAccessibleName(
      /First class 9am–10am, 1 schedule; First class 10am–11am, 0 schedules; First class 11am–12pm, 1 schedule/,
    );
    // A filter's chart ranks nothing.
    expect(card).not.toHaveTextContent("Ranks higher");
  });
});
