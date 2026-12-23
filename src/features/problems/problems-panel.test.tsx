import { act, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  fakeSeatWatchesClient,
  resetSeatWatches,
  seatAlertsAccount,
} from "~/features/alerts/testing";
import { openPlanNow, renderPlanTab } from "~/features/courses/testing";
import { switchSection } from "~/features/schedule/actions";
import { currentView } from "~/features/schedule/schedule-nav";
import type { ShellRoutes } from "~/features/schedule/test-utils";
import { aMeUser, demoPlanB, fixtureTermId } from "~/fixtures";
import { track } from "~/lib/analytics";
import { useWorkspace } from "~/state/workspace-store";
import { ProblemsPanel } from "./problems-panel";

const panels: ShellRoutes = { tabs: { problems: ProblemsPanel } };

vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));

describe("Problems tab", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(track).mockClear();
    resetSeatWatches();
    // Signed in, the shell asks for the list: never the real API here.
    fakeSeatWatchesClient();
  });

  it("lists problems by severity, calmly, with no banner", async () => {
    await renderPlanTab([panels], "problems");
    const warnings = await screen.findByRole("region", {
      name: "Worth a look",
    });
    expect(
      within(warnings).getByRole("button", {
        name: "CMSC330 and ENGL393 overlap",
      }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(
      screen.queryByRole("region", { name: "Won't work as planned" }),
    ).toBeNull();
  });

  it("marks each problem with its kind's icon, as its course's row does", async () => {
    await renderPlanTab([panels], "problems");
    const icon = async (id: string) =>
      (await screen.findAllByTestId(id))[0]?.querySelector("svg");
    expect(await icon("problem-overlap")).toHaveClass("lucide-blend");
    expect(await icon("problem-tight-connection")).toHaveClass("lucide-timer");
    expect(await icon("problem-few-seats")).toHaveClass("lucide-armchair");
  });

  it("puts errors first (cancelled and changed sections in Schedule B)", async () => {
    await renderPlanTab([panels], "problems");
    act(() =>
      useWorkspace.getState().activatePlan(fixtureTermId, demoPlanB.id),
    );
    await screen.findByRole("region", { name: "Won't work as planned" });
    const groups = screen.getAllByRole("region");
    const labels = groups
      .map((g) => g.getAttribute("aria-label"))
      .filter((l) => l !== null && l !== "Week calendar");
    expect(labels[0]).toBe("Won't work as planned");
    // "Keep new times" for the moved section.
    expect(
      within(groups[0] as HTMLElement).getByRole("button", {
        name: /Keep new times/,
      }),
    ).toBeInTheDocument();
    // The walks come after everything that needs a look.
    expect(labels.indexOf("Walks")).toBeGreaterThan(0);
    expect(labels.slice(labels.indexOf("Walks") + 1)).not.toContain(
      "Good to know",
    );
  });

  it("says it kept the changes, not new times, when only the instructor did", async () => {
    const { user } = await renderPlanTab([panels], "problems");
    act(() => {
      const w = useWorkspace.getState();
      useWorkspace.setState({
        plans: w.plans.map((p) =>
          p.id === openPlanNow()?.id
            ? {
                ...p,
                courses: p.courses.map((c) =>
                  c.courseCode === "ENGL393" && c.snapshot
                    ? {
                        ...c,
                        snapshot: { ...c.snapshot, instructors: ["Someone"] },
                      }
                    : c,
                ),
              }
            : p,
        ),
      });
    });
    await user.click(
      await screen.findByRole("button", { name: "Keep changes" }),
    );
    expect(
      await screen.findByText(/^Kept the changes to ENGL393/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/new times/)).toBeNull();
  });

  it("lists walks whether or not anything needs a look, outside the count", async () => {
    await renderPlanTab([panels], "problems");
    const walks = await screen.findByRole("region", { name: "Walks" });
    // Plenty of time is a walk, not a problem.
    expect(
      await within(walks).findByRole("button", {
        name: /^CMSC330 to ECON200, Tue and Thu: Plenty of time/,
      }),
    ).toBeVisible();
    const worthALook = screen.getByRole("region", { name: "Worth a look" });
    expect(worthALook).not.toHaveTextContent("ECON200");
  });

  it("opens the related course", async () => {
    const { user } = await renderPlanTab([panels], "problems");
    await user.click(
      await screen.findByRole("button", {
        name: "CMSC351 0301 has 3 seats left",
      }),
    );
    expect(currentView().drill).toEqual({
      kind: "course",
      courseCode: "CMSC351",
    });
    expect(track).toHaveBeenCalledWith("problem_opened", { kind: "few-seats" });
  });

  it("opens a tight connection's details", async () => {
    const { user } = await renderPlanTab([panels], "problems");
    await user.click(
      await screen.findByRole("button", {
        name: "Tight connection: STAT400 to CMSC351",
      }),
    );
    expect(currentView().drill?.kind).toBe("connection");
  });

  it("applies a one-click fix, undoably", async () => {
    const { user } = await renderPlanTab([panels], "problems");
    const overlap = await screen.findByTestId("problem-overlap");
    const fix = within(overlap).getByRole("button", { name: /^Switch / });
    // The overlap is between two courses, so its words say which one moves
    // and where to, on the button itself: touch has no tooltip.
    const label = fix.textContent ?? "";
    expect(label).toMatch(/^Switch ENGL393 to \w+$/);
    await user.click(fix);
    const switched = openPlanNow()?.courses.find(
      (c) => c.courseCode === "ENGL393",
    );
    expect(label).toContain(switched?.sectionCode ?? "?");
    expect(switched?.sectionCode).not.toBe("0101");
    await waitFor(() =>
      expect(screen.queryByTestId("problem-overlap")).toBeNull(),
    );
    expect(track).toHaveBeenCalledWith("problem_fix_applied", {
      kind: "switch",
      problem: "overlap",
    });
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(await screen.findByTestId("problem-overlap")).toBeInTheDocument();
  });

  it("says what a switch moves, under its button", async () => {
    await renderPlanTab([panels], "problems");
    const walk = await screen.findByTestId("problem-tight-connection");
    const fix = within(walk).getByRole("button", {
      name: "Switch STAT400 to 0201",
    });
    // The meetings that move and the seats, read after the button's name.
    expect(fix).toHaveAccessibleDescription(
      /^\w+day.* \d+(:\d\d)?[ap]m.* · Open \d+$/,
    );
  });

  it("offers one switch once, however many problems it fixes", async () => {
    await renderPlanTab([panels], "problems");
    const overlap = await screen.findByTestId("problem-overlap");
    expect(
      within(overlap).getByRole("button", { name: "Switch ENGL393 to FC01" }),
    ).toBeVisible();
    // The same section's low seats: the words say the switch above does it.
    const seats = screen
      .getAllByTestId("problem-few-seats")
      .find((row) => row.textContent?.startsWith("ENGL393"));
    expect(seats).toHaveTextContent(
      "Switching to ENGL393 FC01 fixes this too.",
    );
    expect(
      within(seats as HTMLElement).queryByRole("button", { name: /^Switch/ }),
    ).toBeNull();
  });

  it("offers to watch a full section for a seat, rather than switch away", async () => {
    seatAlertsAccount(aMeUser());
    await renderPlanTab([panels], "problems");
    // CMSC351 0101 is full (the demo's pinned seats); full sections can be added.
    act(() => {
      switchSection("CMSC351", "0101", "list");
    });
    const full = await screen.findByTestId("problem-full");
    expect(full).toHaveTextContent("CMSC351 0101 is full");
    const watch = within(full).getByRole("button", {
      name: "Watch for a seat, CMSC351 0101",
    });
    expect(watch).toHaveAttribute("data-alert", "none");
    expect(within(full).queryByRole("button", { name: /^Switch / })).toBeNull();
  });

  it("watching takes care of it: the problem becomes a note, Watching for a seat", async () => {
    seatAlertsAccount(aMeUser());
    const client = fakeSeatWatchesClient();
    const { user } = await renderPlanTab([panels], "problems");
    act(() => {
      switchSection("CMSC351", "0101", "list");
    });
    const full = await screen.findByTestId("problem-full");
    await user.click(
      within(full).getByRole("button", {
        name: "Watch for a seat, CMSC351 0101",
      }),
    );
    // The term's first watch explains itself; its own button starts it.
    await user.click(
      await screen.findByRole("button", { name: "Watch for a seat" }),
    );
    expect(client.watch).toHaveBeenCalledOnce();
    const note = await screen.findByTestId("problem-watching");
    expect(screen.queryByTestId("problem-full")).toBeNull();
    expect(note).toHaveTextContent("Watching for a seat in CMSC351 0101");
    expect(note).toHaveTextContent("We'll let you know when a seat opens.");
    expect(
      within(screen.getByRole("region", { name: "Good to know" })).getByTestId(
        "problem-watching",
      ),
    ).toBe(note);
    // Its button stops the watch, and the problem comes back.
    await user.click(
      within(note).getByRole("button", { name: /^Watching CMSC351 0101/ }),
    );
    expect(await screen.findByTestId("problem-full")).toBeInTheDocument();
  });

  it("offers sign-in for the watch when signed out", async () => {
    seatAlertsAccount(null);
    const { user } = await renderPlanTab([panels], "problems");
    act(() => {
      switchSection("CMSC351", "0101", "list");
    });
    const full = await screen.findByTestId("problem-full");
    await user.click(
      within(full).getByRole("button", {
        name: "Watch for a seat, CMSC351 0101",
      }),
    );
    // The frame's own Sign in sits in the app bar: this one is the watch's.
    const watch = await screen.findByRole("dialog", {
      name: "Watch CMSC351 0101 for a seat",
    });
    expect(
      within(watch).getByRole("link", { name: /Sign in/ }),
    ).toBeInTheDocument();
  });

  it("says so when there's nothing to fix", async () => {
    await renderPlanTab([panels], "problems", { demo: false });
    expect(await screen.findByText(/Nothing to check yet/)).toBeInTheDocument();
    // With no classes there are no walks to speak of either.
    expect(screen.queryByRole("region", { name: "Walks" })).toBeNull();
  });
});
