import type { QueryClient } from "@tanstack/react-query";
import { screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { calendarKey } from "~/core/schema";
import { decodeShare, SHARE_PARAM } from "~/core/share";
import { renderPlanTab } from "~/features/courses/testing";
import {
  anUnpublishedCalendar,
  anUntimedMeeting,
  aPlanCourse,
  aSectionSnapshot,
  fixtureTermId,
} from "~/fixtures";
import { track } from "~/lib/analytics";
import { calendarQuery } from "~/state/query/catalog";
import { connectPublished, usePublishedSource } from "~/state/query/published";
import { useWorkspace } from "~/state/workspace-store";

vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));
// The test DOM has no canvas: a stand-in PNG for the week.
const picture = new Blob(["png"], { type: "image/png" });
vi.mock("./week-picture-canvas", () => ({
  paintWeekPicture: vi.fn(async () => picture),
}));

const writeText = vi.fn<(text: string) => Promise<void>>();

/** Call after rendering: user-event installs its own clipboard on setup. */
function stubClipboard() {
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
}

describe("Share, over the calendar", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(track).mockClear();
    writeText.mockReset().mockResolvedValue(undefined);
    toast.dismiss();
  });

  it("opens a popover with the plan's link, which Copy link copies", async () => {
    const { user } = await renderPlanTab([], "courses");
    stubClipboard();
    await user.click(screen.getByRole("button", { name: "Share" }));
    const popover = await screen.findByRole("dialog", {
      name: "Share Schedule A",
    });
    const field = within(popover).getByRole("textbox", { name: "Share link" });
    expect(field).toHaveAttribute("readonly");
    const url = new URL((field as HTMLInputElement).value);
    expect(url.pathname).toBe("/schedule");
    const decoded = decodeShare(url.searchParams.get(SHARE_PARAM) ?? "");
    expect(decoded.ok && decoded.payload).toMatchObject({
      termId: fixtureTermId,
      name: "Schedule A",
      sections: [
        "CMSC351-0301",
        "CMSC330-0103",
        "STAT400-0101",
        "ENGL393-0101",
        "ECON200-0101",
      ],
      saved: ["MUSC130", "PHIL140"],
    });
    // It says what the link is: a copy in the URL, not a live view.
    expect(popover).toHaveTextContent(
      "The link holds a copy of this schedule in the URL itself, so it won't change when you edit the schedule later.",
    );

    await user.click(
      within(popover).getByRole("button", { name: "Copy link" }),
    );
    expect(writeText).toHaveBeenCalledWith(url.toString());
    // Said in place, and to a screen reader, not in a toast.
    expect(
      await within(popover).findByRole("button", { name: "Copied" }),
    ).toBeVisible();
    expect(within(popover).getByRole("status")).toHaveTextContent(
      "Copied link",
    );
    expect(track).toHaveBeenCalledWith("share_link_copied", {
      product: "schedule",
    });
  });

  describe("on a touch screen with a share sheet", () => {
    const share = vi.fn<(data: ShareData) => Promise<void>>();
    const canShare = vi.fn<(data: ShareData) => boolean>();

    beforeEach(() => {
      share.mockReset().mockResolvedValue(undefined);
      canShare.mockReset().mockReturnValue(true);
      Object.defineProperty(navigator, "share", {
        value: share,
        configurable: true,
      });
      Object.defineProperty(navigator, "canShare", {
        value: canShare,
        configurable: true,
      });
      vi.spyOn(window, "matchMedia").mockImplementation(
        (query) =>
          ({
            matches: query === "(hover: none) and (pointer: coarse)",
            media: query,
            addEventListener: () => undefined,
            removeEventListener: () => undefined,
          }) as unknown as MediaQueryList,
      );
    });

    afterEach(() => {
      Reflect.deleteProperty(navigator, "share");
      Reflect.deleteProperty(navigator, "canShare");
      vi.restoreAllMocks();
    });

    it("opens the popover, where Share link hands the link to the sheet", async () => {
      const { user } = await renderPlanTab([], "courses");
      await user.click(screen.getByRole("button", { name: "Share" }));
      const popover = await screen.findByRole("dialog", {
        name: "Share Schedule A",
      });
      // Nothing goes anywhere until they press a button in it.
      expect(share).not.toHaveBeenCalled();
      expect(
        within(popover).queryByRole("button", { name: "Copy link" }),
      ).toBeNull();
      await user.click(
        within(popover).getByRole("button", { name: "Share link" }),
      );
      await vi.waitFor(() =>
        expect(track).toHaveBeenCalledWith("share_link_shared", {
          product: "schedule",
        }),
      );
      const url = new URL(share.mock.calls[0]?.[0].url ?? "");
      expect(url.pathname).toBe("/schedule");
      expect(url.searchParams.get(SHARE_PARAM)).toBeTruthy();
      expect(
        within(popover).getByRole("textbox", { name: "Share link" }),
      ).toHaveValue(url.toString());
    });

    it("does nothing more when the sheet is closed", async () => {
      share.mockRejectedValue(new DOMException("Canceled", "AbortError"));
      const { user } = await renderPlanTab([], "courses");
      stubClipboard();
      await user.click(screen.getByRole("button", { name: "Share" }));
      const popover = await screen.findByRole("dialog", {
        name: "Share Schedule A",
      });
      await user.click(
        within(popover).getByRole("button", { name: "Share link" }),
      );
      await vi.waitFor(() => expect(share).toHaveBeenCalledOnce());
      expect(writeText).not.toHaveBeenCalled();
      expect(track).not.toHaveBeenCalled();
    });

    it("copies the link when the browser refuses the sheet", async () => {
      share.mockRejectedValue(new DOMException("No", "NotAllowedError"));
      const { user } = await renderPlanTab([], "courses");
      stubClipboard();
      await user.click(screen.getByRole("button", { name: "Share" }));
      const popover = await screen.findByRole("dialog", {
        name: "Share Schedule A",
      });
      await user.click(
        within(popover).getByRole("button", { name: "Share link" }),
      );
      expect(await screen.findByText("Copied link")).toBeVisible();
      expect(writeText).toHaveBeenCalledOnce();
    });

    it("sends the week's picture to the sheet as a PNG file", async () => {
      const { user } = await renderPlanTab([], "courses");
      await user.click(screen.getByRole("button", { name: "Share" }));
      const popover = await screen.findByRole("dialog", {
        name: "Share Schedule A",
      });
      const button = within(popover).getByRole("button", {
        name: "Share picture",
      });
      // Drawn as the popover opens, so the sheet gets it within the press.
      await waitFor(() =>
        expect(button).not.toHaveAttribute("aria-disabled", "true"),
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
      await user.click(button);
      await vi.waitFor(() =>
        expect(track).toHaveBeenCalledWith("share_picture_made", {
          via: "share-sheet",
        }),
      );
      const [file] = share.mock.calls[0]?.[0].files ?? [];
      expect(file?.name).toBe("Schedule A week.png");
      expect(file?.type).toBe("image/png");
    });

    it("copies the picture where the sheet takes no files", async () => {
      canShare.mockImplementation((data) => !data.files);
      const { user } = await renderPlanTab([], "courses");
      await user.click(screen.getByRole("button", { name: "Share" }));
      const popover = await screen.findByRole("dialog", {
        name: "Share Schedule A",
      });
      expect(
        within(popover).getByRole("button", { name: "Share link" }),
      ).toBeVisible();
      expect(
        within(popover).getByRole("button", { name: "Copy picture" }),
      ).toBeVisible();
    });
  });

  it("keeps the popover where a mouse points, even with a share sheet", async () => {
    const share = vi.fn();
    Object.defineProperty(navigator, "share", {
      value: share,
      configurable: true,
    });
    try {
      const { user } = await renderPlanTab([], "courses");
      await user.click(screen.getByRole("button", { name: "Share" }));
      expect(
        await screen.findByRole("dialog", { name: "Share Schedule A" }),
      ).toBeVisible();
      expect(share).not.toHaveBeenCalled();
    } finally {
      Reflect.deleteProperty(navigator, "share");
    }
  });

  it("says so when the clipboard is blocked, leaving the link to copy by hand", async () => {
    writeText.mockRejectedValue(new Error("denied"));
    const { user } = await renderPlanTab([], "courses");
    stubClipboard();
    await user.click(screen.getByRole("button", { name: "Share" }));
    const popover = await screen.findByRole("dialog", {
      name: "Share Schedule A",
    });
    await user.click(
      within(popover).getByRole("button", { name: "Copy link" }),
    );
    expect(
      await screen.findByText(/this browser blocked the clipboard/),
    ).toBeVisible();
    expect(track).not.toHaveBeenCalledWith(
      "share_link_copied",
      expect.anything(),
    );
    expect(
      within(popover).getByRole("textbox", { name: "Share link" }),
    ).toBeVisible();
  });
  describe("the week", () => {
    const write = vi.fn<(items: ClipboardItem[]) => Promise<void>>();

    class FakeClipboardItem {
      constructor(readonly items: Record<string, Promise<Blob>>) {}
    }

    beforeEach(() => {
      write.mockReset().mockResolvedValue(undefined);
      vi.stubGlobal("ClipboardItem", FakeClipboardItem);
    });

    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    function stubPictureClipboard() {
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText, write },
        configurable: true,
      });
    }

    function catchDownloads() {
      const created: Blob[] = [];
      vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
        created.push(blob as Blob);
        return "blob:file";
      });
      vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
      const names: string[] = [];
      vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
        function (this: HTMLAnchorElement) {
          names.push(this.download);
        },
      );
      return { created, names };
    }

    it("shows the plan's week and copies it as a picture", async () => {
      const { user } = await renderPlanTab([], "courses");
      stubPictureClipboard();
      await user.click(screen.getByRole("button", { name: "Share" }));
      const popover = await screen.findByRole("dialog", {
        name: "Share Schedule A",
      });
      expect(
        within(popover).getByRole("img", { name: "Schedule A's week" }),
      ).toBeVisible();
      await user.click(
        within(popover).getByRole("button", { name: "Copy picture" }),
      );
      expect(await screen.findByText("Copied picture")).toBeVisible();
      const [item] = write.mock.calls[0]?.[0] ?? [];
      const png = (item as unknown as FakeClipboardItem | undefined)?.items[
        "image/png"
      ];
      // A promise, handed over within the press: Safari takes no other.
      expect(png).toBeInstanceOf(Promise);
      expect(await png).toBe(picture);
      expect(track).toHaveBeenCalledWith("share_picture_made", {
        via: "clipboard",
      });
    });

    it("downloads the picture where the browser can't copy one", async () => {
      vi.unstubAllGlobals();
      const { names } = catchDownloads();
      const { user } = await renderPlanTab([], "courses");
      stubClipboard();
      await user.click(screen.getByRole("button", { name: "Share" }));
      const popover = await screen.findByRole("dialog", {
        name: "Share Schedule A",
      });
      await user.click(
        within(popover).getByRole("button", { name: "Copy picture" }),
      );
      expect(
        await screen.findByText("Downloaded Schedule A week.png"),
      ).toBeVisible();
      expect(names).toEqual(["Schedule A week.png"]);
      expect(track).toHaveBeenCalledWith("share_picture_made", {
        via: "download",
      });
    });

    it("downloads the picture when the clipboard refuses it", async () => {
      write.mockRejectedValue(new DOMException("No", "NotAllowedError"));
      const { names } = catchDownloads();
      const { user } = await renderPlanTab([], "courses");
      stubPictureClipboard();
      await user.click(screen.getByRole("button", { name: "Share" }));
      const popover = await screen.findByRole("dialog", {
        name: "Share Schedule A",
      });
      await user.click(
        within(popover).getByRole("button", { name: "Copy picture" }),
      );
      expect(
        await screen.findByText("Downloaded Schedule A week.png"),
      ).toBeVisible();
      expect(names).toEqual(["Schedule A week.png"]);
    });

    it("adds the plan to a calendar with the term's .ics", async () => {
      const { created, names } = catchDownloads();
      const { user } = await renderPlanTab([], "courses");
      await user.click(screen.getByRole("button", { name: "Share" }));
      const popover = await screen.findByRole("dialog", {
        name: "Share Schedule A",
      });
      const button = within(popover).getByRole("button", {
        name: "Add to calendar",
      });
      await waitFor(() =>
        expect(button).not.toHaveAttribute("aria-disabled", "true"),
      );
      await user.click(button);
      expect(names).toEqual(["terpsicle-spring-2027.ics"]);
      expect(await created[0]?.text()).toContain("BEGIN:VCALENDAR");
      expect(track).toHaveBeenCalledWith("ics_downloaded", {
        events: expect.any(Number),
      });
    });

    it("holds the picture and the calendar back while the plan has no classes", async () => {
      const { user } = await renderPlanTab([], "courses", { demo: false });
      stubPictureClipboard();
      await user.click(screen.getByRole("button", { name: "Share" }));
      const popover = await screen.findByRole("dialog", {
        name: /^Share /,
      });
      const copy = within(popover).getByRole("button", {
        name: "Copy picture",
      });
      const calendar = within(popover).getByRole("button", {
        name: "Add to calendar",
      });
      expect(copy).toHaveAttribute("aria-disabled", "true");
      expect(calendar).toHaveAttribute("aria-disabled", "true");
      await user.click(copy);
      expect(write).not.toHaveBeenCalled();
      // Why, in words on the page: a finger finds no tooltip.
      expect(within(popover).getByText("Add a course first.")).toBeVisible();
      expect(copy).toHaveAccessibleDescription("Add a course first.");
      expect(calendar).toHaveAccessibleDescription("Add a course first.");
      // docs/RULES.md §7: every control in here has words.
      expect(popover.querySelector("[data-tooltip]")).toBeNull();
    });

    /** The term's dates as `read` gives them, from now on. */
    function datesFrom(client: QueryClient, read: () => Promise<unknown>) {
      const { source } = usePublishedSource.getState();
      if (!source) throw new Error("the shell connects a source");
      // The shell read them already, for Now and Next.
      client.removeQueries({
        queryKey: calendarQuery(source, fixtureTermId).queryKey,
      });
      connectPublished({
        kind: source.kind,
        readBinary: (key, options) => source.readBinary(key, options),
        readJson: (key, options) =>
          key === calendarKey(fixtureTermId)
            ? read()
            : source.readJson(key, options),
      });
    }

    async function openShare(dates: () => Promise<unknown>) {
      const view = await renderPlanTab([], "courses");
      datesFrom(view.queryClient, dates);
      await view.user.click(screen.getByRole("button", { name: "Share" }));
      const popover = await screen.findByRole("dialog", { name: /^Share / });
      return {
        ...view,
        popover,
        picture: within(popover).getByRole("button", { name: "Copy picture" }),
        calendar: within(popover).getByRole("button", {
          name: "Add to calendar",
        }),
      };
    }

    it("says the dates are loading, then that they aren't out, aloud", async () => {
      let answer: (file: unknown) => void = () => {};
      const { popover, picture, calendar } = await openShare(
        () => new Promise((resolve) => (answer = resolve)),
      );
      expect(calendar).toHaveAttribute("aria-disabled", "true");
      expect(calendar).toHaveAccessibleDescription("Loading the term's dates…");
      const line = within(popover).getByText("Loading the term's dates…");
      const live = line.closest("[aria-live=polite]");
      expect(live).not.toBeNull();
      answer(anUnpublishedCalendar({ termId: fixtureTermId }));
      await waitFor(() =>
        expect(calendar).toHaveAccessibleDescription(
          "Spring 2027's dates aren't published yet. Check back once the provost posts the academic calendar.",
        ),
      );
      // The same region, there before the words: that's what's read out.
      expect(live?.isConnected).toBe(true);
      expect(live).toHaveTextContent(/^Spring 2027's dates aren't published/);
      // The calendar's reason is no part of the picture's.
      expect(picture).not.toHaveAttribute("aria-disabled", "true");
      expect(picture).toHaveAccessibleDescription("");
    });

    it("says when the dates couldn't load", async () => {
      const { calendar } = await openShare(async () => ({ broken: true }));
      await waitFor(() =>
        expect(calendar).toHaveAccessibleDescription(
          "Couldn't load the term's dates. Check your connection and open Share again.",
        ),
      );
      expect(calendar).toHaveAttribute("aria-disabled", "true");
    });

    it("gives each button its own reason", async () => {
      const { user, queryClient } = await renderPlanTab([], "courses");
      // Its one class is online with no set times, and the dates aren't out.
      useWorkspace.setState((s) => ({
        plans: s.plans.map((p) => ({
          ...p,
          courses: [
            aPlanCourse({
              courseCode: "IDEA311",
              snapshot: aSectionSnapshot({ meetings: [anUntimedMeeting()] }),
            }),
          ],
        })),
      }));
      datesFrom(queryClient, async () =>
        anUnpublishedCalendar({ termId: fixtureTermId }),
      );
      await user.click(screen.getByRole("button", { name: "Share" }));
      const popover = await screen.findByRole("dialog", { name: /^Share / });
      const picture = within(popover).getByRole("button", {
        name: "Copy picture",
      });
      const calendar = within(popover).getByRole("button", {
        name: "Add to calendar",
      });
      await waitFor(() =>
        expect(calendar).toHaveAccessibleDescription(
          /^Spring 2027's dates aren't published yet\./,
        ),
      );
      expect(picture).toHaveAttribute("aria-disabled", "true");
      expect(picture).toHaveAccessibleDescription(
        "A picture needs a class with set times.",
      );
    });
  });
});
