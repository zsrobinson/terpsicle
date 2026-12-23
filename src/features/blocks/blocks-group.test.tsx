import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CoursesPanel } from "~/features/courses/courses-panel";
import { renderPlanTab } from "~/features/courses/testing";
import { currentView } from "~/features/schedule/schedule-nav";
import type { ShellRoutes } from "~/features/schedule/test-utils";
import { aBlock } from "~/fixtures";
import { track } from "~/lib/analytics";
import { useUi } from "~/state/ui-store";
import { useWorkspace } from "~/state/workspace-store";
import { openBlock } from "./actions";
import { BlockDetails } from "./block-details";
import { blockProblem } from "./block-form";
import { weeklyHours } from "./blocks-group";

const panels: ShellRoutes = {
  tabs: { courses: CoursesPanel },
  drills: { block: BlockDetails },
};

vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));

const blocks = () => useWorkspace.getState().blocks;

/** Opens a time select in the form and picks an option ("5pm"). */
async function pickTime(
  user: { click: (element: Element) => Promise<void> },
  form: HTMLElement,
  label: string,
  time: string,
) {
  await user.click(within(form).getByRole("combobox", { name: label }));
  await user.click(await screen.findByRole("option", { name: time }));
}

const group = () => screen.findByRole("region", { name: "Blocks" });

/** "Add a block" opens the form, drilled in over Courses. */
async function openForm(user: { click: (element: Element) => Promise<void> }) {
  await user.click(await screen.findByRole("button", { name: "Add a block" }));
  return screen.findByRole("form", { name: "Add block" });
}

describe("Courses' Blocks group", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(track).mockClear();
  });

  it("lists the term's blocks last, and how much time they keep free", async () => {
    const { sidebar } = await renderPlanTab([panels], "courses");
    const blocksGroup = await group();
    const list = within(blocksGroup).getByRole("list", { name: "Blocks" });
    expect(within(list).getByText("Work")).toBeInTheDocument();
    expect(within(list).getByText("F 1–4pm")).toBeInTheDocument();
    expect(blocksGroup).toHaveTextContent("3 hours a week");
    const row = await screen.findByTestId("course-row-CMSC351");
    expect(
      row.compareDocumentPosition(blocksGroup) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // The form is a view of its own, never in the panel.
    expect(within(sidebar).queryByRole("form")).toBeNull();
  });

  it("opens the form as a drill-in, and Back returns to Courses", async () => {
    const { user } = await renderPlanTab([panels], "courses");
    await openForm(user);
    expect(currentView()).toEqual({
      tab: "courses",
      drill: { kind: "block", blockId: null },
    });
    expect(
      screen.getByText(
        /count as busy time for Fits my schedule, Problems and Generate/,
      ),
    ).toBeInTheDocument();
    // No place field, ever.
    expect(screen.queryByRole("combobox", { name: /place/i })).toBeNull();
    expect(screen.queryByText(/travel time/i)).toBeNull();
    await user.click(screen.getByRole("button", { name: "Back to Courses" }));
    await waitFor(() => expect(currentView().drill).toBeNull());
    expect(currentView().tab).toBe("courses");
  });

  it("adds a block from the form with a preset", async () => {
    const { user } = await renderPlanTab([panels], "courses");
    const form = await openForm(user);
    // Days are toggles that fill when on, like Generate's.
    expect(
      within(form).getByRole("button", { name: "Monday" }),
    ).toHaveAttribute("aria-pressed", "true");
    await user.click(within(form).getByRole("radio", { name: "Gym" }));
    await user.click(within(form).getByRole("button", { name: "Friday" }));
    await pickTime(user, form, "From", "5pm");
    await pickTime(user, form, "To", "6:30pm");
    await user.click(within(form).getByRole("button", { name: "Add block" }));
    const gym = blocks().find((b) => b.label === "Gym");
    expect(gym).toMatchObject({
      days: ["M", "W", "F"],
      start: 1020,
      end: 1110,
    });
    expect(track).toHaveBeenCalledWith("block_created", { via: "form" });
    // Back in Courses, where the new one is.
    await waitFor(() => expect(currentView().drill).toBeNull());
    expect(within(await group()).getByText("Gym")).toBeVisible();
  });

  it("adds one block for a double click on Add block", async () => {
    const { user } = await renderPlanTab([panels], "courses");
    const form = await openForm(user);
    await user.type(within(form).getByLabelText("Name"), "Practice");
    // Both before Back lands, as a browser's do (its history is slower).
    const add = within(form).getByRole("button", { name: "Add block" });
    act(() => {
      add.click();
      add.click();
    });
    await waitFor(() => expect(currentView().drill).toBeNull());
    expect(blocks().filter((b) => b.label === "Practice")).toHaveLength(1);
    // The form is itself again the next time.
    const again = await openForm(user);
    await user.type(within(again).getByLabelText("Name"), "Lunch");
    await user.click(within(again).getByRole("button", { name: "Add block" }));
    expect(blocks().filter((b) => b.label === "Lunch")).toHaveLength(1);
  });

  it("a slower double click on Add block opens nothing in Courses", async () => {
    const { user } = await renderPlanTab([panels], "courses");
    const form = await openForm(user);
    await user.type(within(form).getByLabelText("Name"), "Practice");
    await user.click(within(form).getByRole("button", { name: "Add block" }));
    await waitFor(() => expect(currentView().drill).toBeNull());
    // Back in Courses, a row is where the form's button was.
    const row = await screen.findByRole("button", { name: "Add a block" });
    fireEvent.click(row, { detail: 2 });
    expect(currentView().drill).toBeNull();
    // A click of its own opens the form.
    fireEvent.click(row, { detail: 1 });
    expect(currentView().drill).toEqual({ kind: "block", blockId: null });
  });

  it("won't add a block that ends before it starts", async () => {
    const { user } = await renderPlanTab([panels], "courses");
    const form = await openForm(user);
    await user.type(within(form).getByLabelText("Name"), "Practice");
    await pickTime(user, form, "To", "11am");
    expect(
      within(form).getByRole("button", { name: "Add block" }),
    ).toBeDisabled();
    expect(within(form).getByText("End after it starts.")).toBeInTheDocument();
  });

  it("edits and removes blocks, undoably", async () => {
    const { user } = await renderPlanTab([panels], "courses");
    await user.click(await screen.findByRole("button", { name: "Edit Work" }));
    const edit = await screen.findByRole("form", { name: "Save" });
    const label = within(edit).getByLabelText("Name");
    await user.clear(label);
    await user.type(label, "Shift");
    await user.click(within(edit).getByRole("button", { name: "Save" }));
    expect(blocks().map((b) => b.label)).toEqual(["Shift"]);
    await waitFor(() => expect(currentView().drill).toBeNull());

    await user.click(screen.getByRole("button", { name: "Remove Shift" }));
    expect(blocks()).toEqual([]);
    await user.click(await screen.findByRole("button", { name: "Undo" }));
    await waitFor(() =>
      expect(blocks().map((b) => b.label)).toEqual(["Shift"]),
    );
  });

  it("removes a block from its form, as a click on the calendar opens", async () => {
    const { user } = await renderPlanTab([panels], "courses");
    const work = blocks()[0];
    if (!work) throw new Error("no block");
    act(() => openBlock(work.id));
    const edit = await screen.findByRole("form", { name: "Save" });
    await user.click(within(edit).getByRole("button", { name: "Remove" }));
    expect(blocks()).toEqual([]);
    await waitFor(() => expect(currentView().drill).toBeNull());
    await user.click(await screen.findByRole("button", { name: "Undo" }));
    await waitFor(() => expect(blocks()).toEqual([work]));
  });

  it("goes back to Courses from a block that's gone", async () => {
    await renderPlanTab([panels], "courses");
    act(() => useUi.setState({ restored: true }));
    act(() => openBlock("block-gone-0001"));
    await waitFor(() => expect(currentView().drill).toBeNull());
    expect(currentView().tab).toBe("courses");
  });

  it("words what's missing", () => {
    const base = { label: "Lunch", days: ["M" as const], start: 720, end: 780 };
    expect(blockProblem(base)).toBeNull();
    expect(blockProblem({ ...base, label: " " })).toBe("Add a name.");
    expect(blockProblem({ ...base, days: [] })).toBe("Pick at least one day.");
    expect(blockProblem({ ...base, end: 720 })).toBe("End after it starts.");
  });
});

describe("with no blocks", () => {
  it("offers one, and the form says what they're for", async () => {
    const { user } = await renderPlanTab([panels], "courses", { demo: false });
    const empty = await group();
    expect(within(empty).queryByRole("list")).toBeNull();
    await openForm(user);
    expect(screen.getByText(/^Blocks count as busy time/)).toBeVisible();
  });
});

describe("weeklyHours", () => {
  it("says how many hours a week blocks keep free", () => {
    expect(weeklyHours([])).toBeNull();
    const lunch = aBlock({ days: ["M", "W", "F"], start: 720, end: 780 });
    expect(weeklyHours([lunch])).toBe("3 hours a week");
    const gym = aBlock({ days: ["Tu"], start: 1020, end: 1050 });
    expect(weeklyHours([lunch, gym])).toBe("3.5 hours a week");
    expect(weeklyHours([aBlock({ days: ["M"], start: 720, end: 780 })])).toBe(
      "1 hour a week",
    );
  });
});
