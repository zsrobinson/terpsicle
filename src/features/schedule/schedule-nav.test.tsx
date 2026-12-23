import { act, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { demoPlans } from "~/fixtures";
import { seedDemoWorkspace, TEST_TERM_ID } from "~/state/testing";
import { type UiState, useUi } from "~/state/ui-store";
import { useWorkspace } from "~/state/workspace-store";
import { openPlan } from "./actions";
import { useDrillEntry } from "./drill-entry";
import {
  closeDrill,
  currentView,
  goBack,
  goTo,
  isArrival,
  openDrill,
} from "./schedule-nav";
import {
  currentPath,
  renderShell,
  type ShellRoutes,
  settle,
} from "./test-utils";

vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));

// Where the scheduler is lives in its routes (src/features/schedule/README.md, "URL
// state"). These go through the router as the app does, and check the URL
// and history it leaves.

function Details() {
  const entry = useDrillEntry("course");
  return <p>Details for {entry.courseCode}</p>;
}
function Connection() {
  return <p>Connection details</p>;
}
function Block() {
  const { blockId } = useDrillEntry("block");
  return <p>{blockId === null ? "A new block" : `Block ${blockId}`}</p>;
}
function WalkSettings() {
  return <p>Pace and accessible routes</p>;
}
const routes: ShellRoutes = {
  drills: {
    course: Details,
    connection: Connection,
    block: Block,
    "walk-settings": WalkSettings,
  },
};

const rail = () => screen.getByRole("navigation", { name: "Sidebar tabs" });
const railTab = (name: string) => within(rail()).getByRole("button", { name });
const historyIndex = (router: { history: { location: { state: unknown } } }) =>
  (router.history.location.state as { __TSR_index: number }).__TSR_index;

/** Local state has loaded, as the app's bootstrap says once it has. */
async function restore(patch: Partial<UiState> = {}) {
  act(() => useUi.setState({ ...patch, restored: true }));
  await settle();
}

beforeEach(() => {
  localStorage.clear();
});

describe("old-style URLs", () => {
  it("send a seat-alert email's course link to course details, replacing it", async () => {
    const { router } = await renderShell({
      routes,
      path: `/schedule?term=${TEST_TERM_ID}&course=cmsc216`,
    });
    expect(currentPath()).toBe(
      `/schedule/course/CMSC216?term=${TEST_TERM_ID}&tab=courses`,
    );
    expect(screen.getByText("Details for CMSC216")).toBeVisible();
    // Replaced, and then the tab put under it: Back stays in the app.
    expect(historyIndex(router)).toBe(1);
    expect(
      screen.getByRole("button", { name: "Back to Courses" }),
    ).toBeVisible();
  });

  it("send a tab to its route, with the params it reads", async () => {
    await renderShell({
      routes,
      path: "/schedule?tab=search&q=algo&level=300",
    });
    expect(currentPath()).toBe("/schedule/search?q=algo&level=300");
    expect(railTab("Search")).toHaveAttribute("aria-pressed", "true");
  });

  it("send `?tab=generate` to Generate", async () => {
    await renderShell({ routes, path: "/schedule?tab=generate&view=results" });
    // The results aren't saved, so the form shows (and the URL says so).
    expect(currentPath()).toBe("/schedule/generate");
  });

  it("send a connection over its tab", async () => {
    await renderShell({
      routes,
      path: "/schedule?tab=travel&connection=M%3Aa%3Eb",
    });
    // Travel's walks are in Problems now.
    expect(currentPath()).toMatch(
      /^\/schedule\/connection\/M%3Aa%3Eb\?tab=problems$/,
    );
    expect(screen.getByText("Connection details")).toBeVisible();
    expect(railTab("Problems")).toHaveAttribute("aria-pressed", "true");
  });

  it("drop a generated plan that's gone after a reload, for Generate", async () => {
    await renderShell({
      routes,
      path: "/schedule?tab=generate&result=r3&view=results",
    });
    expect(currentPath()).toBe("/schedule/generate");
  });

  it("land an old course link's view as the drill-in's jump, and drop the hash", async () => {
    // `/courses/CMSC216?view=grades` redirects here (routes/courses.$code.tsx).
    const { router } = await renderShell({
      routes,
      path: `/schedule/course/CMSC216?tab=search&term=${TEST_TERM_ID}#grades`,
    });
    expect(screen.getByText("Details for CMSC216")).toBeVisible();
    expect(currentView().drill).toEqual({
      kind: "course",
      courseCode: "CMSC216",
      tab: "grades",
    });
    expect(router.history.location.hash).toBe("");
    // Search was put under it: Back stays in the app.
    expect(
      screen.getByRole("button", { name: "Back to Search" }),
    ).toBeVisible();
  });

  it("ignore a hash that names no place in course details", async () => {
    await renderShell({
      routes,
      path: `/schedule/course/CMSC216?tab=search&term=${TEST_TERM_ID}#nowhere`,
    });
    expect(currentView().drill).toEqual({
      kind: "course",
      courseCode: "CMSC216",
    });
  });

  it("keep a share link on /schedule, and open the saved view under it", async () => {
    await renderShell({ routes, path: "/schedule?plan=abc" });
    expect(currentPath()).toBe("/schedule?plan=abc");
    await restore({ lastTab: "problems" });
    expect(currentPath()).toMatch(/^\/schedule\/problems\?plan=abc&term=/);
  });
});

describe("plain /schedule", () => {
  it("opens the saved view once local state has loaded", async () => {
    const { router } = await renderShell({ routes, path: "/schedule" });
    await restore({
      lastTab: "search",
      lastDrill: { kind: "course", courseCode: "CMSC351" },
    });
    expect(currentPath()).toMatch(
      /^\/schedule\/course\/CMSC351\?term=\d+&planId=\w+&tab=search$/,
    );
    // Over its tab, so Back goes there, not out of the app.
    expect(historyIndex(router)).toBe(1);
    act(() => {
      goBack();
    });
    await settle();
    expect(currentPath()).toMatch(/^\/schedule\/search\?term=/);
  });

  it("marks what it opens as the arrival's, and a move from there as a move", async () => {
    const { router } = await renderShell({ routes, path: "/schedule" });
    await restore({
      lastTab: "search",
      lastDrill: { kind: "course", courseCode: "CMSC351" },
    });
    expect(isArrival(router.history.location.state)).toBe(true);
    act(() => openDrill({ kind: "connection", connectionId: "M:a>b" }));
    expect(isArrival(router.history.location.state)).toBe(false);
    // Back to the saved course: still where the page arrived.
    act(() => {
      goBack();
    });
    await settle();
    expect(isArrival(router.history.location.state)).toBe(true);
    // A move in place there is a move.
    act(() => openDrill({ kind: "course", courseCode: "CMSC330" }));
    expect(isArrival(router.history.location.state)).toBe(false);
  });

  it("gives way to the first view opened from it, so Back doesn't stop there", async () => {
    const { router, user } = await renderShell({ routes, path: "/schedule" });
    await user.click(railTab("Problems"));
    expect(currentPath()).toBe("/schedule/problems");
    expect(historyIndex(router)).toBe(0);
  });

  it("never undoes a tab opened while saved state was loading", async () => {
    const { user } = await renderShell({ routes, path: "/schedule" });
    await user.click(railTab("Problems"));
    await restore({ lastTab: "search" });
    expect(currentPath()).toMatch(/^\/schedule\/problems\?term=/);
    expect(railTab("Problems")).toHaveAttribute("aria-pressed", "true");
  });
});

describe("drill-ins under the tool they belong to", () => {
  it("marks a link's view and the tab under it as the arrival's", async () => {
    const { router } = await renderShell({
      routes,
      path: "/schedule/course/CMSC351",
    });
    expect(currentView().drill?.kind).toBe("course");
    expect(isArrival(router.history.location.state)).toBe(true);
    act(() => {
      goBack();
    });
    await settle();
    expect(isArrival(router.history.location.state)).toBe(true);
  });

  it("opens a block's link over Courses, and the form that adds one", async () => {
    await renderShell({ routes, path: "/schedule/block/block-work" });
    expect(screen.getByText("Block block-work")).toBeVisible();
    expect(railTab("Courses")).toHaveAttribute("aria-pressed", "true");
    act(() => {
      goBack();
    });
    await settle();
    expect(currentPath()).toBe("/schedule/courses");

    act(() => openDrill({ kind: "block", blockId: null }));
    expect(currentPath()).toBe("/schedule/block/new?tab=courses");
    expect(screen.getByText("A new block")).toBeVisible();
  });

  it("opens a connection's link and Walk settings' over Problems", async () => {
    await renderShell({ routes, path: "/schedule/connection/M%3Aa%3Eb" });
    expect(currentView()).toEqual({
      tab: "problems",
      drill: { kind: "connection", connectionId: "M:a>b" },
    });
    // Its settings drill in over it, and Back returns to it.
    act(() => openDrill({ kind: "walk-settings" }));
    expect(currentPath()).toBe("/schedule/walk-settings?tab=problems");
    expect(screen.getByText("Pace and accessible routes")).toBeVisible();
    act(() => {
      goBack();
    });
    await settle();
    expect(currentView().drill?.kind).toBe("connection");
    act(() => {
      goBack();
    });
    await settle();
    expect(currentPath()).toBe("/schedule/problems");
  });

  it("goes back from a connection to the tool it was opened over", async () => {
    await renderShell({ routes, path: "/schedule/search" });
    act(() => openDrill({ kind: "connection", connectionId: "M:a>b" }));
    act(() => {
      goBack();
    });
    await settle();
    expect(currentPath()).toBe("/schedule/search");
  });
});

describe("history", () => {
  it("pushes tabs and drill-ins, and never the same URL twice", async () => {
    const { router, user } = await renderShell({ routes });
    await user.click(railTab("Search"));
    expect(historyIndex(router)).toBe(1);
    act(() => openDrill({ kind: "course", courseCode: "CMSC351" }));
    expect(historyIndex(router)).toBe(2);
    expect(currentPath()).toBe("/schedule/course/CMSC351?tab=search");
    // Opening what's open, or a details sub-tab: no new entry.
    act(() => openDrill({ kind: "course", courseCode: "CMSC351" }));
    act(() =>
      openDrill({ kind: "course", courseCode: "CMSC351", tab: "grades" }),
    );
    expect(historyIndex(router)).toBe(2);
    expect(currentView().drill).toEqual({
      kind: "course",
      courseCode: "CMSC351",
      tab: "grades",
    });
  });

  it("leaves Plan's ?from= to the page it landed on, never a later move", async () => {
    const { user } = await renderShell({
      routes,
      path: `/schedule/courses?term=${TEST_TERM_ID}&from=plan`,
    });
    await user.click(railTab("Search"));
    expect(currentPath()).toBe(`/schedule/search?term=${TEST_TERM_ID}`);
    act(() => openDrill({ kind: "course", courseCode: "CMSC351" }));
    expect(currentPath()).not.toContain("from=");
  });

  it("Back is the browser's Back, and Forward returns", async () => {
    const { router } = await renderShell({ routes });
    act(() => openDrill({ kind: "course", courseCode: "CMSC351" }));
    act(() => openDrill({ kind: "course", courseCode: "CMSC330" }));
    // One course for another replaced its entry (the owner, Dec 9).
    expect(historyIndex(router)).toBe(1);
    act(() => {
      goBack();
    });
    await settle();
    expect(currentView().drill).toBeNull();
    expect(historyIndex(router)).toBe(0);
    act(() => router.history.forward());
    await settle();
    expect(currentView().drill).toMatchObject({ courseCode: "CMSC330" });
    expect(screen.getByText("Details for CMSC330")).toBeVisible();
  });

  it("closing a view goes somewhere new: it pushes, and Back reopens it", async () => {
    const { router } = await renderShell({ routes });
    act(() => openDrill({ kind: "course", courseCode: "CMSC351" }));
    act(() => {
      closeDrill();
    });
    expect(currentPath()).toBe("/schedule/courses");
    expect(historyIndex(router)).toBe(2);
    act(() => router.history.back());
    await settle();
    expect(screen.getByText("Details for CMSC351")).toBeVisible();
  });

  it("drilling in reopens a collapsed sidebar", async () => {
    const { user } = await renderShell({ routes });
    await user.click(railTab("Courses"));
    expect(useUi.getState().sidebarOpen).toBe(false);
    act(() => openDrill({ kind: "course", courseCode: "CMSC351" }));
    expect(useUi.getState().sidebarOpen).toBe(true);
    expect(screen.getByText("Details for CMSC351")).toBeVisible();
  });

  it("a move through history reopens a collapsed sidebar", async () => {
    const { router, user } = await renderShell({ routes });
    await user.click(railTab("Problems"));
    await user.click(railTab("Problems"));
    expect(useUi.getState().sidebarOpen).toBe(false);
    act(() => router.history.back());
    await settle();
    expect(useUi.getState().sidebarOpen).toBe(true);
    expect(railTab("Courses")).toHaveAttribute("aria-pressed", "true");
  });
});

describe("leaving for another product", () => {
  it("a correction made while the next page loads leaves the address alone", async () => {
    const { router } = await renderShell({
      routes,
      path: "/schedule/connection/M%3Aa%3Eb?tab=problems",
    });
    await act(async () => {
      // Chat's tab tapped: its address, with Schedule on screen still.
      router.history.push("/chat");
      // The connection turns out to be gone (connection-details.tsx).
      goTo({ tab: currentView().tab, drill: null }, { replace: true });
    });
    await settle();
    expect(router.history.location.pathname).toBe("/chat");
  });
});

describe("the term and the open plan", () => {
  async function renderDemo() {
    const view = await renderShell({ routes });
    act(() => seedDemoWorkspace());
    await restore();
    return view;
  }

  it("are written to the URL once loaded, replacing the entry", async () => {
    const { router } = await renderDemo();
    expect(currentPath()).toBe(
      `/schedule/courses?term=${TEST_TERM_ID}&planId=${demoPlans[0]?.id}`,
    );
    expect(historyIndex(router)).toBe(0);
  });

  it("a planId that isn't one of this browser's plans is replaced", async () => {
    await renderShell({
      routes,
      path: `/schedule/courses?term=${TEST_TERM_ID}&planId=plan-nope-0001`,
    });
    act(() => seedDemoWorkspace());
    await restore();
    expect(currentPath()).toBe(
      `/schedule/courses?term=${TEST_TERM_ID}&planId=${demoPlans[0]?.id}`,
    );
    expect(useWorkspace.getState().activePlanByTerm[TEST_TERM_ID]).toBe(
      demoPlans[0]?.id,
    );
  });

  it("a plan tab pushes; an edit that moves the open plan replaces", async () => {
    const { router } = await renderDemo();
    const b = demoPlans[1];
    if (!b) throw new Error("no Schedule B");
    act(() => openPlan(TEST_TERM_ID, b.id));
    expect(currentPath()).toContain(`planId=${b.id}`);
    expect(historyIndex(router)).toBe(1);

    act(() => {
      useWorkspace.getState().undo();
      useWorkspace
        .getState()
        .activatePlan(TEST_TERM_ID, demoPlans[0]?.id ?? "");
    });
    await settle();
    expect(currentPath()).toContain(`planId=${demoPlans[0]?.id}`);
    expect(historyIndex(router)).toBe(1);

    // Back follows the URL back into the store.
    act(() => router.history.back());
    await settle();
    expect(useWorkspace.getState().activePlanByTerm[TEST_TERM_ID]).toBe(
      demoPlans[0]?.id,
    );
  });

  it("saves the view on screen for the next visit, when it's restorable", async () => {
    await renderDemo();
    act(() =>
      goTo({
        tab: "problems",
        drill: { kind: "connection", connectionId: "M:a>b" },
      }),
    );
    await settle();
    expect(useUi.getState()).toMatchObject({
      lastTab: "problems",
      lastDrill: { kind: "connection", connectionId: "M:a>b" },
    });
    // A generated plan isn't saved (results aren't), so none is remembered.
    act(() =>
      goTo({
        tab: "generate",
        drill: { kind: "generated-plan", resultId: "r1" },
      }),
    );
    await settle();
    expect(useUi.getState().lastDrill).toBeNull();
  });
});
