import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type { Plan } from "~/core/schema";
import { MOBILE_QUERY } from "~/hooks/use-media-query";
import { track } from "~/lib/analytics";
import { expectPrivateClicks } from "~/lib/analytics-test-utils";
import { useWorkspace } from "~/state/workspace-store";
import { copyPlan, deletePlan } from "./actions";
import { splitTabs } from "./plan-tabs";
import { currentView } from "./schedule-nav";
import { renderShell } from "./test-utils";

vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));

const planNav = () => screen.getByRole("navigation", { name: "Schedules" });
const tabNames = () =>
  within(planNav())
    .getAllByRole("listitem")
    .map((t) => t.textContent);

async function setup() {
  const view = await renderShell();
  await screen.findByRole("button", { name: "Schedule A" });
  return view;
}

async function openPlanMenu(user: Awaited<ReturnType<typeof setup>>["user"]) {
  const selected = within(planNav())
    .getAllByRole("button")
    .find((t) => t.getAttribute("aria-current") === "true");
  await user.click(
    screen.getByRole("button", { name: `${selected?.textContent} options` }),
  );
  return screen.findByRole("menu");
}

describe("plan tabs", () => {
  beforeEach(() => {
    vi.mocked(track).mockClear();
  });

  it("starts a first visit with one empty plan", async () => {
    await setup();
    expect(tabNames()).toEqual(["Schedule A"]);
    expect(screen.getByRole("button", { name: "Schedule A" })).toHaveAttribute(
      "aria-current",
      "true",
    );
  });

  it("+ makes an empty plan, a copy, or opens Generate", async () => {
    const { user } = await setup();
    await user.click(screen.getByRole("button", { name: "New schedule" }));
    await user.click(
      await screen.findByRole("menuitem", { name: /Empty schedule/ }),
    );
    expect(tabNames()).toEqual(["Schedule A", "Schedule B"]);
    expect(track).toHaveBeenCalledWith("plan_created", { source: "empty" });

    await user.click(screen.getByRole("button", { name: "New schedule" }));
    await user.click(
      await screen.findByRole("menuitem", { name: /Copy of Schedule B/ }),
    );
    expect(tabNames()).toEqual([
      "Schedule A",
      "Schedule B",
      "Copy of Schedule B",
    ]);

    await user.click(screen.getByRole("button", { name: "New schedule" }));
    await user.click(
      await screen.findByRole("menuitem", { name: /Generate schedules/ }),
    );
    expect(currentView().tab).toBe("generate");
    expect(screen.getByRole("heading", { name: "Generate" })).toBeVisible();
  });

  it("renames from the menu, and Esc cancels", async () => {
    const { user } = await setup();
    const menu = await openPlanMenu(user);
    await user.click(within(menu).getByRole("menuitem", { name: "Rename" }));
    const field = screen.getByRole("textbox", { name: "Schedule name" });
    expect(field).toHaveFocus();
    await user.clear(field);
    await user.type(field, "Chill week{Enter}");
    expect(tabNames()).toEqual(["Chill week"]);
    expect(track).toHaveBeenCalledWith("plan_renamed", { via: "menu" });
    // Focus stays with the schedule, not at the page's top.
    expect(screen.getByRole("button", { name: "Chill week" })).toHaveFocus();

    await user.dblClick(screen.getByRole("button", { name: "Chill week" }));
    await user.type(
      screen.getByRole("textbox", { name: "Schedule name" }),
      "zzz{Escape}",
    );
    expect(tabNames()).toEqual(["Chill week"]);
    expect(screen.getByRole("button", { name: "Chill week" })).toHaveFocus();
  });

  it("doesn't take focus later, when the renamed schedule's tab goes", async () => {
    const { user } = await setup();
    await user.dblClick(screen.getByRole("button", { name: "Schedule A" }));
    await user.keyboard("Mornings off{Enter}");
    const tab = screen.getByRole("button", { name: "Mornings off" });
    expect(tab).toHaveFocus();
    act(() => tab.blur());
    await act(() => new Promise((r) => setTimeout(r, 20)));
    const plan = useWorkspace.getState().plans[0];
    if (!plan) throw new Error("no plan");
    act(() => deletePlan(plan.id));
    await screen.findByRole("button", { name: "Schedule A" });
    expect(document.body).toHaveFocus();
  });

  it("stops renaming a schedule that's deleted on another device", async () => {
    const { user } = await setup();
    const [first] = useWorkspace.getState().plans;
    if (!first) throw new Error("no plan");
    act(() => copyPlan(first.id));
    await user.dblClick(
      screen.getByRole("button", { name: "Copy of Schedule A" }),
    );
    expect(
      screen.getByRole("textbox", { name: "Schedule name" }),
    ).toBeVisible();
    const copy = useWorkspace.getState().plans.find((p) => p.id !== first.id);
    const without = () => act(() => useWorkspace.setState({ plans: [first] }));
    without();
    expect(tabNames()).toEqual(["Schedule A"]);
    // Back again (undo, a sync), it's a tab and not a field someone left.
    act(() => useWorkspace.setState({ plans: copy ? [first, copy] : [first] }));
    expect(tabNames()).toEqual(["Schedule A", "Copy of Schedule A"]);
    expect(screen.queryByRole("textbox", { name: "Schedule name" })).toBeNull();
  });

  it("leaves focus where a click away from the name put it", async () => {
    const { user } = await setup();
    await user.dblClick(screen.getByRole("button", { name: "Schedule A" }));
    await user.keyboard("Mornings off");
    await user.click(screen.getByRole("button", { name: "New schedule" }));
    await waitFor(() => expect(tabNames()).toEqual(["Mornings off"]));
    expect(
      screen.getByRole("button", { name: "Mornings off" }),
    ).not.toHaveFocus();
  });

  it("the Enter that picks a character while typing one doesn't save the name", async () => {
    const { user } = await setup();
    await user.dblClick(screen.getByRole("button", { name: "Schedule A" }));
    const field = screen.getByRole("textbox", { name: "Schedule name" });
    fireEvent.keyDown(field, { key: "Enter", isComposing: true });
    expect(field).toBeInTheDocument();
    expect(field).toHaveFocus();
  });

  it("keeps a schedule name off clicks on both controls", async () => {
    const { user } = await setup();
    await user.dblClick(screen.getByRole("button", { name: "Schedule A" }));
    await user.keyboard("Therapy{Enter}");
    for (const name of ["Therapy", "Therapy options"]) {
      expectPrivateClicks(screen.getByRole("button", { name }), "Therapy");
    }
  });

  it("double-click renames in place", async () => {
    const { user } = await setup();
    await user.dblClick(screen.getByRole("button", { name: "Schedule A" }));
    expect(
      screen.getByRole("textbox", { name: "Schedule name" }),
    ).toHaveFocus();
    // The old name is selected, so typing replaces it.
    await user.keyboard("Mornings off{Enter}");
    expect(tabNames()).toEqual(["Mornings off"]);
    expect(track).toHaveBeenCalledWith("plan_renamed", {
      via: "double-click",
    });
  });

  it("duplicates and deletes from the menu; Undo in the toast brings it back", async () => {
    const { user } = await setup();
    await user.click(
      within(await openPlanMenu(user)).getByRole("menuitem", {
        name: "Duplicate",
      }),
    );
    expect(tabNames()).toEqual(["Schedule A", "Copy of Schedule A"]);

    // Press twice: the first press asks in place, and deletes nothing.
    const menu = await openPlanMenu(user);
    await user.click(within(menu).getByRole("menuitem", { name: "Delete" }));
    expect(tabNames()).toEqual(["Schedule A", "Copy of Schedule A"]);
    await user.click(
      within(menu).getByRole("menuitem", {
        name: "Delete Copy of Schedule A?",
      }),
    );
    expect(tabNames()).toEqual(["Schedule A"]);
    expect(screen.queryByRole("dialog")).toBeNull();
    const toast = await screen.findByText("Deleted Copy of Schedule A");
    expect(toast).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(tabNames()).toEqual(["Schedule A", "Copy of Schedule A"]);
    expect(track).toHaveBeenCalledWith("undo_used", { via: "toast" });
  });

  it("marks the main schedule once there are two, and makes a draft main with Undo", async () => {
    const { user } = await setup();
    const marked = () =>
      within(planNav())
        .getAllByRole("button")
        .filter((b) => b.getAttribute("aria-describedby"))
        .map((b) => b.textContent);
    // One plan: nothing to choose between, so no mark and no menu item.
    expect(marked()).toEqual([]);
    expect(
      within(await openPlanMenu(user)).queryByRole("menuitem", {
        name: /Make main schedule/,
      }),
    ).toBeNull();
    await user.keyboard("{Escape}");

    await user.click(screen.getByRole("button", { name: "New schedule" }));
    await user.click(
      await screen.findByRole("menuitem", { name: /Empty schedule/ }),
    );
    // Schedule B is open, and a draft: the first plan is main.
    expect(marked()).toEqual(["Schedule A"]);
    expect(
      screen.getByRole("button", { name: "Schedule A" }),
    ).toHaveAccessibleDescription("Your main schedule");
    const makeMain = within(await openPlanMenu(user)).getByRole("menuitem", {
      name: /Make main schedule/,
    });
    // One line, a 32px item like the menu's others: what it does is its
    // tooltip, not a two-line hint under it (review r10).
    expect(makeMain.querySelector("[data-item-hint]")).toBeNull();
    await user.click(makeMain);
    expect(marked()).toEqual(["Schedule B"]);
    expect(track).toHaveBeenCalledWith("plan_made_main", { via: "menu" });
    expect(
      await screen.findByText(/^Schedule B is your main schedule for /),
    ).toBeVisible();
    expect(
      screen.getByText("Chat, Plan, Todo and your calendar use it now."),
    ).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(marked()).toEqual(["Schedule A"]);
  });

  it("passes main to the next tab when the main schedule is deleted, and says so", async () => {
    const { user } = await setup();
    await user.click(screen.getByRole("button", { name: "New schedule" }));
    await user.click(
      await screen.findByRole("menuitem", { name: /Empty schedule/ }),
    );
    await user.click(screen.getByRole("button", { name: "Schedule A" }));
    const menu = await openPlanMenu(user);
    await user.click(within(menu).getByRole("menuitem", { name: "Delete" }));
    await user.click(
      within(menu).getByRole("menuitem", { name: "Delete Schedule A?" }),
    );
    expect(tabNames()).toEqual(["Schedule B"]);
    expect(await screen.findByText("Deleted Schedule A")).toBeVisible();
    expect(
      screen.getByText(/^Schedule B is your main schedule for .* now\.$/),
    ).toBeVisible();
  });

  it("⌘Z / Ctrl+Z undoes, ⇧ redoes", async () => {
    const { user } = await setup();
    await user.click(
      within(await openPlanMenu(user)).getByRole("menuitem", {
        name: "Duplicate",
      }),
    );
    await user.keyboard("{Control>}z{/Control}");
    expect(tabNames()).toEqual(["Schedule A"]);
    await user.keyboard("{Control>}{Shift>}z{/Shift}{/Control}");
    expect(tabNames()).toEqual(["Schedule A", "Copy of Schedule A"]);
  });
});

describe("splitTabs", () => {
  const plans = ["A", "B", "C", "D", "E", "F", "G"].map(
    (l, order) => ({ id: `plan${l}xxxx`, name: `Plan ${l}`, order }) as Plan,
  );
  const ids = (ps: readonly Plan[]) => ps.map((p) => p.name.slice(-1)).join("");

  it("shows every tab up to the limit", () => {
    const { visible, overflow } = splitTabs(plans.slice(0, 5), 5);
    expect(ids(visible)).toBe("ABCDE");
    expect(overflow).toEqual([]);
  });

  it("keeps the same tabs whichever is open: the rest, the open one among them, behind the overflow (review round 17)", () => {
    const { visible, overflow } = splitTabs(plans, 5);
    expect(ids(visible)).toBe("ABCDE");
    expect(ids(overflow)).toBe("FG");
  });

  it("shows the first tab where there's room for one", () => {
    expect(ids(splitTabs(plans, 1).visible)).toBe("A");
    expect(ids(splitTabs(plans, 0).overflow)).toBe("ABCDEFG");
  });
});

describe("the phone's rename", () => {
  it("ends with its schedule, never going on to name the next one", async () => {
    const media = vi.spyOn(window, "matchMedia").mockImplementation(
      (query) =>
        ({
          matches: query === MOBILE_QUERY,
          media: query,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
        }) as unknown as MediaQueryList,
    );
    onTestFinished(() => media.mockRestore());
    const { user } = await renderShell();
    const menu = () => screen.findByRole("button", { name: /, Schedule A/ });
    await menu();
    const [first] = useWorkspace.getState().plans;
    if (!first) throw new Error("no plan");
    act(() => copyPlan(first.id));
    await user.click(
      await screen.findByRole("button", { name: /, Copy of Schedule A/ }),
    );
    await user.click(await screen.findByRole("menuitem", { name: /^Rename/ }));
    await user.keyboard("Morn");
    // Deleted on the laptop as you type.
    act(() => useWorkspace.setState({ plans: [first] }));
    expect(screen.queryByRole("textbox", { name: "Schedule name" })).toBeNull();
    await user.keyboard("ings off{Enter}");
    expect(await menu()).toBeVisible();
    expect(useWorkspace.getState().plans).toEqual([first]);
  });
});
