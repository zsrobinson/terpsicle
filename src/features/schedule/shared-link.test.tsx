import { act, screen, waitFor, within } from "@testing-library/react";
import { deflateSync, strToU8 } from "fflate";
import { describe, expect, it, vi } from "vitest";
import { encodeShare, toBase64Url } from "~/core/share";
import { aBlock, archivedFixtureTermId, aSharePayload } from "~/fixtures";
import { track } from "~/lib/analytics";
import { plansInTerm } from "~/state/plan-ops";
import { locationWith } from "~/state/testing";
import { useUi } from "~/state/ui-store";
import { useWorkspace } from "~/state/workspace-store";
import { renderShell, restoreLocalState } from "./test-utils";

vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));

// The archived term, so the link's term differs from the default one.
const TERM = archivedFixtureTermId;

async function sharedLink() {
  return encodeShare(
    aSharePayload({ termId: TERM, sections: ["CMSC131-0101"] }),
  );
}

function asPhone() {
  return vi.spyOn(window, "matchMedia").mockImplementation(
    (query) =>
      ({
        matches: query.includes("max-width"),
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList,
  );
}

describe("shared link view", () => {
  it("shows the pill in place of the plan tabs, and changes nothing", async () => {
    const onClearShared = vi.fn();
    await renderShell({ sharedParam: await sharedLink(), onClearShared });
    await restoreLocalState();
    expect(await screen.findByText("Shared schedule")).toBeVisible();
    expect(screen.queryByRole("navigation", { name: "Schedules" })).toBeNull();
    // The link's term shows, but the person's last term isn't changed.
    expect(await screen.findByText("Summer 2026")).toBeVisible();
    // The week is the shared schedule's.
    expect((await screen.findAllByText("CMSC131")).length).toBeGreaterThan(0);
    expect(useUi.getState().lastTermId).toBeNull();
    expect(useWorkspace.getState().plans).toEqual([]);
    expect(track).toHaveBeenCalledWith("shared_link_opened", { outcome: "ok" });
  });

  it("Save a copy makes a plan and clears the link", async () => {
    const onClearShared = vi.fn();
    const { user } = await renderShell({
      sharedParam: await sharedLink(),
      onClearShared,
    });
    await user.click(
      await screen.findByRole("button", { name: "Save a copy" }),
    );
    await waitFor(() => expect(onClearShared).toHaveBeenCalled());
    const plans = plansInTerm(useWorkspace.getState().plans, TERM);
    expect(plans).toMatchObject([
      { courses: [{ courseCode: "CMSC131", sectionCode: "0101" }] },
    ]);
    expect(track).toHaveBeenCalledWith("shared_plan_saved", {
      droppedSections: 0,
    });
  });

  it("undo and redo's keys leave your own schedules alone while it's open", async () => {
    const { user } = await renderShell({ sharedParam: await sharedLink() });
    await restoreLocalState();
    expect(await screen.findByText("Shared schedule")).toBeVisible();
    const store = useWorkspace.getState;
    act(() =>
      store().commit("Added Gym", (w) => ({
        ...w,
        blocks: [...w.blocks, aBlock({ termId: TERM })],
      })),
    );
    await user.keyboard("{Control>}z{/Control}");
    expect(store().blocks).toHaveLength(1);
    act(() => void store().undo());
    await user.keyboard("{Control>}{Shift>}z{/Shift}{/Control}");
    expect(store().blocks).toHaveLength(0);
  });

  it("undoing a saved copy leaves the term its empty schedule", async () => {
    const { user, setProps } = await renderShell({
      sharedParam: await sharedLink(),
      onClearShared: () => setProps({ sharedParam: undefined }),
    });
    await user.click(
      await screen.findByRole("button", { name: "Save a copy" }),
    );
    await user.click(await screen.findByRole("button", { name: "Undo" }));
    expect(plansInTerm(useWorkspace.getState().plans, TERM)).toMatchObject([
      { name: "Schedule A", courses: [] },
    ]);
    expect(
      await screen.findByRole("button", { name: "Schedule A" }),
    ).toBeVisible();
  });

  it("✕ goes back to your plans", async () => {
    const onClearShared = vi.fn();
    const { user, setProps } = await renderShell({
      sharedParam: await sharedLink(),
      onClearShared,
    });
    await user.click(
      await screen.findByRole("button", { name: "Close shared schedule" }),
    );
    expect(onClearShared).toHaveBeenCalled();
    setProps({ onClearShared });
    expect(
      await screen.findByRole("button", { name: "Schedule A" }),
    ).toBeVisible();
  });

  it("on a phone, the bar holds the pill alone, its ✕ clear of the status", async () => {
    // Below md: the term beside the pill pushed its ✕ under the problem count.
    const media = asPhone();
    try {
      await renderShell({ sharedParam: await sharedLink() });
      const banner = await screen.findByRole("banner");
      expect(
        await within(banner).findByRole("button", {
          name: "Close shared schedule",
        }),
      ).toBeInTheDocument();
      // The term is the drawer's to say, right under it.
      expect(within(banner).queryByText("Summer 2026")).toBeNull();
    } finally {
      media.mockRestore();
    }
  });

  it("on a phone, the resting drawer says it's shared, and its term", async () => {
    const phone = asPhone();
    try {
      await renderShell({ sharedParam: await sharedLink() });
      expect(
        await screen.findByRole("button", {
          name: "Shared schedule, Summer 2026. Raise the panel",
        }),
      ).toBeInTheDocument();
    } finally {
      phone.mockRestore();
    }
  });

  it("a broken link says so and returns to your plans", async () => {
    const onClearShared = vi.fn();
    await renderShell({ sharedParam: "garbage", onClearShared });
    expect(
      await screen.findByText(/incomplete or damaged/),
    ).toBeInTheDocument();
    expect(onClearShared).toHaveBeenCalled();
  });

  it("a link from a newer version offers Reload, back to the link", async () => {
    const assign = vi.fn();
    vi.spyOn(window, "location", "get").mockReturnValue(
      locationWith({
        href: "https://terpsicle.com/schedule?plan=newer",
        assign,
      }),
    );
    const onClearShared = vi.fn();
    // Version 2 of the wire format: newer than this build reads.
    const newer = toBase64Url(
      deflateSync(strToU8(JSON.stringify([2, TERM])), { level: 9 }),
    );
    const { user } = await renderShell({ sharedParam: newer, onClearShared });
    expect(
      await screen.findByText(/made by a newer version of Terpsicle/),
    ).toBeInTheDocument();
    expect(onClearShared).toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Reload" }));
    expect(assign).toHaveBeenCalledWith(
      "https://terpsicle.com/schedule?plan=newer",
    );
    vi.restoreAllMocks();
  });
});
