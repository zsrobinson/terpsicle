import { act, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { calendarKey } from "~/core/schema";
import {
  fakeSeatWatchesClient,
  resetSeatWatches,
  seatAlertsAccount,
  watching,
} from "~/features/alerts/testing";
import { renderPlanTab } from "~/features/courses/testing";
import { switchSection } from "~/features/schedule/actions";
import { currentView } from "~/features/schedule/schedule-nav";
import type { ShellRoutes } from "~/features/schedule/test-utils";
import {
  aMeUser,
  aSeatWatch,
  demoPlanB,
  fixtureTermId,
  mockDataSource,
} from "~/fixtures";
import { track } from "~/lib/analytics";
import { useCatalog } from "~/state/catalog-store";
import { createBucketDataSource, DataError } from "~/state/data-source";
import { activePlanId } from "~/state/plan-ops";
import { connectPublished } from "~/state/query/published";
import { useWorkspace } from "~/state/workspace-store";
import { RegisterPanel } from "./register-panel";

const panels: ShellRoutes = { tabs: { register: RegisterPanel } };

/** The open plan's Registered marks. */
function registeredMarks(): readonly string[] | undefined {
  const w = useWorkspace.getState();
  const id = activePlanId(w, fixtureTermId);
  return w.plans.find((p) => p.id === id)?.registered;
}

vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));

const writeText = vi.fn<(text: string) => Promise<void>>();

/** Call after rendering: user-event installs its own clipboard on setup. */
function stubClipboard() {
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
}

describe("Register tab", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(track).mockClear();
    writeText.mockReset().mockResolvedValue(undefined);
    toast.dismiss();
    resetSeatWatches();
    // Signed in, the shell asks for the list: never the real API here.
    fakeSeatWatchesClient();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("orders the checklist by who fills first, each with a backup or none", async () => {
    await renderPlanTab([panels], "register");
    const list = await screen.findByRole("list", {
      name: "Registration checklist",
    });
    const rows = within(list).getAllByRole("listitem");
    // Its seat counts say when Testudo gave them.
    expect(screen.getByText(/^Seats as of /)).toBeInTheDocument();
    // Fewest open seats first: ENGL393 (2 left), CMSC351 (3), STAT400 (6).
    expect(rows.map((r) => r.dataset.testid)).toEqual([
      "checklist-ENGL393-0101",
      "checklist-CMSC351-0301",
      "checklist-STAT400-0101",
      "checklist-CMSC330-0103",
      "checklist-ECON200-0101",
    ]);
    await waitFor(() =>
      expect(rows[1]).toHaveTextContent(/Backup \w{4}|No backup fits/),
    );
    expect(within(list).getAllByText("No backup fits").length).toBeGreaterThan(
      0,
    );
    // The backup leads with its code, then who teaches it; that it also
    // fits is said once, above the list.
    expect(screen.getByTestId("checklist-ECON200-0101")).toHaveTextContent(
      /Backup 0201\s*·\s*Daniel Novak/,
    );
    // The separator goes with the name, so a line that breaks between them
    // never ends on it.
    expect(
      [
        ...screen
          .getByTestId("checklist-ECON200-0101")
          .querySelectorAll("[data-phrase]"),
      ].map((p) => p.textContent?.trim()),
    ).toEqual(["Backup 0201", "· Daniel Novak"]);
    expect(
      screen.getByText(/Backups also fit your schedule\./),
    ).toBeInTheDocument();
  });

  it("says on both rows when two classes overlap, as Testudo would refuse the second", async () => {
    await renderPlanTab([panels], "register");
    // The demo's ENGL393 0101 and CMSC330 0103 meet at once.
    expect(await screen.findByTestId("overlap-ENGL393-0101")).toHaveTextContent(
      "Overlaps CMSC330",
    );
    expect(screen.getByTestId("overlap-CMSC330-0103")).toHaveTextContent(
      "Overlaps ENGL393",
    );
    // The work block overlapping a class isn't Testudo's business.
    expect(screen.queryByTestId("overlap-STAT400-0101")).toBeNull();
  });

  it("says a one-section course has no other section, not that no backup fits", async () => {
    await renderPlanTab([panels], "register");
    act(() => {
      switchSection("CMSC425", "0101", "list");
    });
    const row = await screen.findByTestId("checklist-CMSC425-0101");
    await waitFor(() => expect(row).toHaveTextContent("The only section"));
    expect(row).not.toHaveTextContent("No backup fits");
  });

  it("marks a section Registered in the plan itself, quietly and undoably", async () => {
    const { user } = await renderPlanTab([panels], "register");
    const box = await screen.findByRole("checkbox", {
      name: "Registered for CMSC351 0301",
    });
    await user.click(box);
    expect(box).toBeChecked();
    expect(registeredMarks()).toEqual(["CMSC351-0301"]);
    expect(track).toHaveBeenCalledWith("registration_item_checked", {});
    const row = screen.getByTestId("checklist-CMSC351-0301");
    expect(row).toHaveTextContent("Registered");
    expect(screen.getByText("1 of 5 registered")).toBeInTheDocument();
    // No toast for a tick; ⌘Z takes it back.
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    await user.keyboard("{Control>}z{/Control}");
    await waitFor(() => expect(box).not.toBeChecked());
    expect(registeredMarks()).toBeUndefined();
  });

  it("copies the course or the section code, for Testudo's two fields", async () => {
    const { user } = await renderPlanTab([panels], "register");
    stubClipboard();
    const row = await screen.findByTestId("checklist-CMSC351-0301");
    await user.click(within(row).getByRole("button", { name: "Copy 0301" }));
    expect(writeText).toHaveBeenLastCalledWith("0301");
    expect(await screen.findByText("Copied 0301")).toBeVisible();
    await user.click(within(row).getByRole("button", { name: "Copy CMSC351" }));
    expect(writeText).toHaveBeenLastCalledWith("CMSC351");
    expect(track).toHaveBeenCalledWith("registration_code_copied", {});
  });

  it("copies the section codes the way Testudo takes them, in the list's order", async () => {
    const { user } = await renderPlanTab([panels], "register");
    stubClipboard();
    await user.click(
      await screen.findByRole("button", {
        name: "Copy all course and section codes",
      }),
    );
    expect(writeText).toHaveBeenCalledWith(
      [
        "ENGL393 0101",
        "CMSC351 0301",
        "STAT400 0101",
        "CMSC330 0103",
        "ECON200 0101",
      ].join("\n"),
    );
    expect(await screen.findByText("Copied 5 section codes")).toBeVisible();
    expect(track).toHaveBeenCalledWith("export_codes_copied", { count: 5 });
  });

  it("copies the rest once some are registered, and all of them once they all are", async () => {
    const { user } = await renderPlanTab([panels], "register");
    stubClipboard();
    const tick = async (name: string) =>
      user.click(
        await screen.findByRole("checkbox", { name: `Registered for ${name}` }),
      );
    await tick("ENGL393 0101");
    await tick("STAT400 0101");
    await user.click(screen.getByRole("button", { name: "Copy the rest" }));
    expect(writeText).toHaveBeenLastCalledWith(
      ["CMSC351 0301", "CMSC330 0103", "ECON200 0101"].join("\n"),
    );
    await tick("CMSC351 0301");
    await tick("CMSC330 0103");
    await tick("ECON200 0101");
    await user.click(
      screen.getByRole("button", {
        name: "Copy all course and section codes",
      }),
    );
    expect(writeText.mock.lastCall?.[0].split("\n")).toHaveLength(5);
  });

  it("opens Testudo's Drop/Add, where the codes go", async () => {
    await renderPlanTab([panels], "register");
    const link = await screen.findByRole("link", {
      name: "Register on Testudo",
    });
    expect(link).toHaveAttribute(
      "href",
      "https://app.testudo.umd.edu/main/dropAdd",
    );
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("names a cancelled section the list can't have, and leads to Problems", async () => {
    const { user } = await renderPlanTab([panels], "register");
    expect(screen.queryByTestId("cancelled-line")).toBeNull();
    act(() =>
      useWorkspace.getState().activatePlan(fixtureTermId, demoPlanB.id),
    );
    const line = await screen.findByTestId("cancelled-line");
    expect(line).toHaveTextContent(
      /^\w{4}\d{3} \d{4} was cancelled\. See Problems\.$/,
    );
    await user.click(within(line).getByRole("button", { name: "Problems" }));
    expect(currentView().tab).toBe("problems");
  });

  it("offers no seat watch in an archived term, whose seats never change", async () => {
    await renderPlanTab([panels], "register");
    act(() => seatAlertsAccount(null));
    const bell = { name: /^Watch for a seat/ };
    expect((await screen.findAllByRole("button", bell)).length).toBeGreaterThan(
      0,
    );
    // The same schedule, in a term Testudo has dropped since.
    act(() =>
      useCatalog.setState((s) => ({
        terms:
          s.terms?.map((t) =>
            t.id === fixtureTermId ? { ...t, status: "archived" } : t,
          ) ?? null,
      })),
    );
    await waitFor(() => expect(screen.queryByRole("button", bell)).toBeNull());
  });

  it("says so when the clipboard is blocked", async () => {
    writeText.mockRejectedValue(new Error("denied"));
    const { user } = await renderPlanTab([panels], "register");
    stubClipboard();
    await user.click(
      await screen.findByRole("button", {
        name: "Copy all course and section codes",
      }),
    );
    expect(
      await screen.findByText(/this browser blocked the clipboard/),
    ).toBeVisible();
    expect(track).not.toHaveBeenCalledWith(
      "export_codes_copied",
      expect.anything(),
    );
  });

  it("downloads an .ics of the plan", async () => {
    const created: Blob[] = [];
    vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
      created.push(blob as Blob);
      return "blob:ics";
    });
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});
    const { user } = await renderPlanTab([panels], "register");
    const button = await screen.findByRole("button", {
      name: /Add to your calendar/,
    });
    await waitFor(() =>
      expect(button).not.toHaveAttribute("aria-disabled", "true"),
    );
    await user.click(button);
    expect(click).toHaveBeenCalled();
    const text = await created[0]?.text();
    expect(text).toContain("BEGIN:VCALENDAR");
    expect(text).toContain("CMSC351");
    expect(
      await screen.findByText(/^Downloaded terpsicle-spring-2027\.ics$/),
    ).toBeInTheDocument();
    expect(track).toHaveBeenCalledWith("ics_downloaded", {
      events: expect.any(Number),
    });
  });

  it("says when the term's dates didn't load, and Try again loads them", async () => {
    const { user, queryClient } = await renderPlanTab([panels], "register");
    const button = await screen.findByRole("button", {
      name: /Add to your calendar/,
    });
    await waitFor(() =>
      expect(button).not.toHaveAttribute("aria-disabled", "true"),
    );
    // The term's calendar, out of reach: the connection dropped.
    const bucket = createBucketDataSource(mockDataSource);
    let down = true;
    act(() =>
      connectPublished({
        ...bucket,
        readJson: async (key, options) => {
          if (key === calendarKey(fixtureTermId) && down)
            throw new DataError(key, "network", "offline");
          return bucket.readJson(key, options);
        },
      }),
    );
    await act(() =>
      queryClient.resetQueries({
        predicate: (q) => q.queryKey[2] === calendarKey(fixtureTermId),
      }),
    );
    expect(
      await screen.findByText(/Couldn't load the term's dates/),
    ).toBeInTheDocument();
    down = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() =>
      expect(screen.queryByText(/Couldn't load the term's dates/)).toBeNull(),
    );
    expect(button).not.toHaveAttribute("aria-disabled", "true");
  });

  it("offers Reload when the term's dates are in a newer format than this tab reads", async () => {
    const { queryClient } = await renderPlanTab([panels], "register");
    await screen.findByRole("button", { name: /Add to your calendar/ });
    const bucket = createBucketDataSource(mockDataSource);
    act(() =>
      connectPublished({
        ...bucket,
        readJson: async (key, options) => {
          const raw = await bucket.readJson(key, options);
          return key === calendarKey(fixtureTermId)
            ? { ...(raw as object), schemaVersion: 99 }
            : raw;
        },
      }),
    );
    await act(() =>
      queryClient.resetQueries({
        predicate: (q) => q.queryKey[2] === calendarKey(fixtureTermId),
      }),
    );
    expect(
      await screen.findByText(
        "Terpsicle has been updated since this page opened. Reload to get the term's dates.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reload" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  describe("watching for a seat", () => {
    const here = aSeatWatch({ sectionKey: "CMSC351-0301" });
    const otherTerm = aSeatWatch({
      termId: "202608",
      sectionKey: "ENGL393-0101",
      lastNotifiedAt: "2026-09-25T14:00:00.000Z",
    });

    it("lists watches; Stop is immediate, with Undo", async () => {
      const client = fakeSeatWatchesClient([here, otherTerm]);
      const { user, queryClient } = await renderPlanTab([panels], "register");
      act(() => watching(queryClient, aMeUser(), here, otherTerm));
      const list = await screen.findByRole("region", {
        name: "Watching for a seat",
      });
      const row = within(list).getByTestId("seat-watch-CMSC351-0301");
      expect(row).toHaveTextContent("Watching · Since Sep 24");
      // Another term's watch says which term.
      expect(
        within(list).getByTestId("seat-watch-ENGL393-0101"),
      ).toHaveTextContent(/Fall 2026.*Last notified Sep 25/);

      await user.click(within(row).getByRole("button", { name: "Stop" }));
      await waitFor(() =>
        expect(screen.queryByTestId("seat-watch-CMSC351-0301")).toBeNull(),
      );
      expect(client.unwatch).toHaveBeenCalledWith({
        termId: fixtureTermId,
        sectionKey: "CMSC351-0301",
      });
      expect(track).toHaveBeenCalledWith("seat_watch_stopped", {});
      // No dialog: Undo in the toast brings it back.
      await user.click(await screen.findByRole("button", { name: "Undo" }));
      expect(
        await screen.findByTestId("seat-watch-CMSC351-0301"),
      ).toBeInTheDocument();
      expect(client.watch).toHaveBeenCalledWith({
        termId: fixtureTermId,
        sectionKey: "CMSC351-0301",
      });
    });

    it("hides the list with no watches, signed out, or while seat alerts are off", async () => {
      const { queryClient } = await renderPlanTab([panels], "register");
      act(() => watching(queryClient, aMeUser()));
      expect(
        screen.queryByRole("region", { name: "Watching for a seat" }),
      ).toBeNull();
      act(() => resetSeatWatches());
      expect(
        screen.queryByRole("region", { name: "Watching for a seat" }),
      ).toBeNull();
    });
  });
});
