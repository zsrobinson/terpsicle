import { act, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderPlanTab } from "~/features/courses/testing";
import { demoPlan } from "~/fixtures";
import { useWorkspace } from "~/state/workspace-store";

vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));

describe("the schedules menu", () => {
  beforeEach(() => localStorage.clear());

  it("counts the courses its credits count, and says so when all are bookmarked", async () => {
    const { user } = await renderPlanTab([], "courses");
    await user.click(
      await screen.findByRole("button", { name: "Spring 2027, Schedule A" }),
    );
    const row = await screen.findByRole("menuitemradio", {
      name: /^Schedule A/,
    });
    // Five placed, two bookmarked (~/fixtures).
    expect(row).toHaveTextContent(/5 courses · 16 credits/);
    act(() =>
      useWorkspace.setState((s) => ({
        plans: s.plans.map((p) =>
          p.id === demoPlan.id
            ? { ...p, courses: p.courses.filter((c) => !c.sectionCode) }
            : p,
        ),
      })),
    );
    expect(row).toHaveTextContent(/2 bookmarked/);
  });
});
