import { act, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAccount } from "~/features/auth/account-store";
import {
  resetSyncedPrefsForTests,
  syncedPrefs,
} from "~/features/prefs/synced-prefs";
import { closeDrill, goTo, openDrill } from "~/features/schedule/schedule-nav";
import { renderShell } from "~/features/schedule/test-utils";
import {
  aPlan,
  demoBlocks,
  demoCourseColors,
  demoPlan,
  demoPlans,
  fixtureTermId,
} from "~/fixtures";
import { useCatalog } from "~/state/catalog-store";
import { loadCampus } from "~/state/testing";
import { useWorkspace } from "~/state/workspace-store";
import { overlapHintWords } from "./one-hint";

vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));

/** The shell, signed out, with `plans` and the term loaded. */
async function renderWith(plans = [...demoPlans], active = demoPlan.id) {
  const view = await renderShell();
  await act(async () => {
    useAccount.setState({ status: "signed-out", user: null });
    useWorkspace.setState({
      plans,
      blocks: [...demoBlocks],
      colors: Object.fromEntries(
        demoCourseColors.map((c) => [c.courseCode, c.color]),
      ),
      activePlanByTerm: { [fixtureTermId]: active },
    });
    await useCatalog.getState().ensureTerm(fixtureTermId);
    await loadCampus(view.queryClient);
  });
  const calendar = screen.getByRole("region", { name: "Week calendar" });
  return { ...view, calendar };
}

const shown = () =>
  [...document.querySelectorAll<HTMLElement>("[data-one-hint]")].map(
    (el) => el.dataset.oneHint,
  );

describe("one hint at a time", () => {
  beforeEach(() => {
    localStorage.clear();
    resetSyncedPrefsForTests();
  });

  it("shows the most pressing hint on the demo week, alone, and reads it out", async () => {
    await renderWith();
    // The demo's week has an overlap and a walk: the overlap comes first.
    await waitFor(() => expect(shown()).toEqual(["overlap"]));
    expect(
      screen.getByText("Two things on your week overlap. Problems says which."),
    ).toBeVisible();
    expect(screen.getByText(/^Hint: Two things on your week/)).toHaveClass(
      "sr-only",
    );
    // Its tab's shortcut is said ("Press 3", the kit's key), and only where
    // there's a keyboard: hidden on a touch screen and on a phone.
    const shortcut = document.querySelector("[data-hint-shortcut]");
    expect(shortcut).toHaveTextContent(/^Press 3$/);
    expect(shortcut?.querySelector("kbd")).not.toBeNull();
    expect(shortcut).toHaveClass("pointer-coarse:hidden", "max-md:hidden");
  });

  it("Got it closes a hint for good, as a synced pref, and the next one waits its turn", async () => {
    const { user } = await renderWith();
    await waitFor(() => expect(shown()).toEqual(["overlap"]));
    const gotIt = screen.getByRole("button", { name: "Got it" });
    expect(gotIt).toHaveAccessibleDescription(/overlap/);
    await user.click(gotIt);
    expect(syncedPrefs().hints?.dismissed).toEqual(["overlap"]);
    await waitFor(() => expect(shown()).toEqual(["walk"]));
    expect(
      screen.getByText(
        "The pills and warnings on your week are walks with little time. Click one for the route.",
      ),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Got it" }));
    await waitFor(() => expect(shown()).toEqual(["class"]));
    await user.click(screen.getByRole("button", { name: "Got it" }));
    // Five courses and nothing registered: Register is worth knowing.
    await waitFor(() => expect(shown()).toEqual(["register"]));
    await user.click(screen.getByRole("button", { name: "Got it" }));
    await waitFor(() => expect(shown()).toEqual([]));
    expect(syncedPrefs().hints?.dismissed).toEqual([
      "overlap",
      "walk",
      "class",
      "register",
    ]);
  });

  it("is done once you do what it says", async () => {
    const { calendar, user } = await renderWith();
    await waitFor(() => expect(shown()).toEqual(["overlap"]));
    // Problems opened: the overlap hint is done.
    act(() => goTo({ tab: "problems", drill: null }));
    act(() => goTo({ tab: "courses", drill: null }));
    await waitFor(() => expect(shown()).toEqual(["walk"]));
    // A walk's details: the walk hint is done.
    act(() => openDrill({ kind: "connection", connectionId: "x" }));
    act(() => closeDrill());
    await waitFor(() => expect(shown()).toEqual(["class"]));
    // A click on a class: done too.
    const [block] = within(calendar).getAllByRole("button", {
      name: /^CMSC351 0301/,
    });
    if (!block) throw new Error("no CMSC351 block");
    await user.click(block);
    await user.keyboard("{Escape}");
    // Register opened: the last one's done.
    act(() => goTo({ tab: "register", drill: null }));
    act(() => goTo({ tab: "courses", drill: null }));
    await waitFor(() =>
      expect(syncedPrefs().hints?.dismissed).toEqual([
        "overlap",
        "walk",
        "class",
        "register",
      ]),
    );
    expect(shown()).toEqual([]);
  });

  it("gives way to what the canvas is saying, and comes back after", async () => {
    await renderWith();
    await waitFor(() => expect(shown()).toEqual(["overlap"]));
    act(() => openDrill({ kind: "course", courseCode: "CMSC351" }));
    expect(shown()).toEqual([]);
    expect(screen.getByText(/Showing every section of/)).toBeVisible();
    act(() => closeDrill());
    await waitFor(() => expect(shown()).toEqual(["overlap"]));
  });

  it("says nothing on an empty plan, where the first visit's card is", async () => {
    const empty = aPlan({ id: "plan_empty", courses: [] });
    const { calendar } = await renderWith([empty], empty.id);
    // Only the demo's blocks on the week: nothing placed yet.
    expect(
      (await within(calendar).findAllByRole("button", { name: /^Work,/ }))
        .length,
    ).toBeGreaterThan(0);
    expect(shown()).toEqual([]);
  });
});

// The overlap hint counts what Problems lists (review round 13: "Two things
// on your week overlap" beside five overlaps in Problems).
describe("overlapHintWords", () => {
  it("says one overlap as two things", () => {
    expect(overlapHintWords(1).words).toBe(
      "Two things on your week overlap. Problems says which.",
    );
  });

  it("counts more, in words and in the short forms' digits", () => {
    expect(overlapHintWords(5)).toEqual({
      words: "Five overlaps on your week. Problems lists them.",
      short: "5 overlaps. See Problems.",
      shortest: "5 overlaps.",
    });
    expect(overlapHintWords(12).words).toBe(
      "12 overlaps on your week. Problems lists them.",
    );
  });
});
