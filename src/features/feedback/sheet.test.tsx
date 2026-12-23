import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MeUser } from "~/core/schema";
import type { FeedbackSendInput } from "~/core/schema/feedback";
import { FLAGS_OFF, useAccount } from "~/features/auth/account-store";
import { aMeUser } from "~/fixtures";
import { ApiCallError } from "~/server/fns/api";
import { RADIUS } from "~/ui/radius";
import { SEGMENTS } from "~/ui/segments";
import { Toaster } from "~/ui/sonner";
import { TooltipProvider } from "~/ui/tooltip";
import { useDraft } from "./draft-store";
import { usePins } from "./pin-store";
import { type Shot, shotFromFile, takeScreenshot } from "./screenshot";
import { FeedbackForm } from "./sheet";

const api = vi.hoisted(() => ({
  send: vi.fn(),
  undo: vi.fn(),
  pin: vi.fn(),
  pins: vi.fn(),
}));
vi.mock("~/server/fns/feedback-api", () => ({ feedbackApi: api }));

// Canvas and modern-screenshot don't run in happy-dom: a stand-in shot.
vi.mock("./screenshot", async (original) => {
  const real = await original<typeof import("./screenshot")>();
  const shot = (): Shot => ({
    source: document.createElement("canvas"),
    crop: null,
    boxes: [],
    blob: new Blob(["x"], { type: "image/webp" }),
    type: "image/webp",
    width: 10,
    height: 10,
    url: "blob:shot",
    edited: false,
    fromFile: false,
  });
  return {
    ...real,
    takeScreenshot: vi.fn(async () => shot()),
    shotFromFile: vi.fn(async () => null),
    base64Of: vi.fn(async () => "UklGRg=="),
    releaseShot: vi.fn(),
  };
});

const STUDENT = aMeUser();
const ADMIN = aMeUser({ id: "tadmin", isAdmin: true });

function signedInAs(user: MeUser | null) {
  useAccount.setState({
    status: user ? "signed-in" : "signed-out",
    flags: { ...FLAGS_OFF, signIn: true },
    user,
    deleteAfter: null,
  });
}

const wrap = (node: ReactNode) =>
  render(
    <TooltipProvider delayDuration={0}>
      {node}
      <Toaster />
    </TooltipProvider>,
  );

function renderForm() {
  const onSent = vi.fn();
  const onStartPin = vi.fn();
  wrap(
    <FeedbackForm product="schedule" onSent={onSent} onStartPin={onStartPin} />,
  );
  return { onSent, onStartPin, user: userEvent.setup() };
}

const sent = () => api.send.mock.calls[0]?.[0] as FeedbackSendInput;

beforeEach(() => {
  signedInAs(null);
  useDraft.getState().clear();
  useDraft.setState({ mode: "bug", sending: false });
  api.send.mockResolvedValue({
    id: "AAAAAAAAAAAAAAAAAAAAAA",
    undoToken: "B".repeat(43),
  });
  api.undo.mockResolvedValue({ status: "undone" });
  api.pins.mockResolvedValue({ pins: [] });
});

afterEach(() => vi.clearAllMocks());

describe("the feedback sheet", () => {
  it("asks a bug what happened and what was expected", async () => {
    renderForm();
    expect(screen.getByRole("radio", { name: "Report a bug" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByLabelText("What happened?")).toBeInTheDocument();
    expect(screen.getByLabelText(/What did you expect\?/)).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Pin a note" })).toBeNull();
  });

  // Pick-one, so the kit's segmented pill, never check chips (review round
  // 14): one track, the chosen one raised on it, no checks.
  it("picks the kind on the kit's segmented pill, not check chips", async () => {
    const { user } = renderForm();
    const group = screen.getByRole("radiogroup", {
      name: "What kind of feedback",
    });
    for (const token of SEGMENTS.split(" ").filter((c) => !c.includes(":")))
      expect(group).toHaveClass(token);
    expect(group.querySelector("[data-chip-check]")).toBeNull();
    const bug = screen.getByRole("radio", { name: "Report a bug" });
    const idea = screen.getByRole("radio", { name: "Suggest a feature" });
    expect(bug).toHaveAttribute("aria-checked", "true");
    expect(idea).toHaveAttribute("aria-checked", "false");
    // One gliding fill is the hover over the options.
    expect(group.querySelectorAll("[data-glide-fill]")).toHaveLength(1);

    await user.click(idea);
    expect(idea).toHaveAttribute("aria-checked", "true");
    expect(bug).toHaveAttribute("aria-checked", "false");
    expect(screen.getByLabelText("What would help?")).toBeInTheDocument();
  });

  it("uses the kit's checkboxes and a row's corner on the text box", () => {
    renderForm();
    expect(screen.getByTestId("feedback-context")).toHaveClass("kit-check");
    const box = screen.getByLabelText("What happened?");
    expect(box).toHaveClass(RADIUS.row);
    expect(box).not.toHaveClass("rounded-2xl");
    const line = screen.getByTestId("feedback-context-line");
    expect(line).not.toHaveClass("break-all");
  });

  it("never leaves the build id alone on a line: it's in one phrase with the theme", () => {
    renderForm();
    const phrases = [
      ...screen
        .getByTestId("feedback-context-line")
        .querySelectorAll("[data-phrase]"),
    ];
    // Each phrase unbreakable, the last the theme with the build id ("dev").
    for (const p of phrases) expect(p).toHaveClass("whitespace-nowrap");
    expect(phrases.at(-1)?.textContent).toMatch(/(Light|Dark) · dev$/);
  });

  it("starts no line with a separator: each phrase leads with its own, clipped where it starts a line (review round 17)", () => {
    renderForm();
    const line = screen.getByTestId("feedback-context-line");
    expect(line).toHaveClass("overflow-hidden");
    const list = line.querySelector("[data-phrase-line]");
    expect(list).toHaveClass("-ml-3", "flex-wrap");
    expect(line.querySelectorAll("[data-phrase]").length).toBe(4);
  });

  it("asks an idea what would help", async () => {
    const { user } = renderForm();
    await user.click(screen.getByRole("radio", { name: "Suggest a feature" }));
    expect(screen.getByLabelText("What would help?")).toBeInTheDocument();
    expect(screen.queryByLabelText(/What did you expect\?/)).toBeNull();
  });

  it("says quietly what's lost when a box is turned off", async () => {
    const { user } = renderForm();
    await user.click(screen.getByTestId("feedback-context"));
    expect(
      screen.getByText("Without this, bugs are harder for us to track down."),
    ).toBeInTheDocument();
    await user.click(screen.getByTestId("feedback-screenshot"));
    expect(
      screen.getByText(
        "Without a screenshot, it's harder to see what you saw.",
      ),
    ).toBeInTheDocument();
  });

  it("sends a bug with the screenshot and context, then offers Undo", async () => {
    const { user, onSent } = renderForm();
    await screen.findByTestId("feedback-shot");
    await user.type(
      screen.getByLabelText("What happened?"),
      "The map is blank",
    );
    await user.type(screen.getByLabelText(/What did you expect\?/), "A route");
    await user.click(screen.getByRole("button", { name: "Send feedback" }));
    await waitFor(() => expect(onSent).toHaveBeenCalled());
    expect(sent()).toMatchObject({
      kind: "bug",
      product: "schedule",
      text: "The map is blank",
      expected: "A route",
      screenshot: { type: "image/webp", data: "UklGRg==" },
      reply: false,
    });
    expect(sent().context?.version).toBe("dev");
    expect(
      await screen.findByText("Sent. Thanks for telling us."),
    ).toBeInTheDocument();
    // The draft is empty for next time.
    expect(useDraft.getState().text).toBe("");

    await user.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() =>
      expect(api.undo).toHaveBeenCalledWith({
        id: "AAAAAAAAAAAAAAAAAAAAAA",
        undoToken: "B".repeat(43),
      }),
    );
    // The words come back to fix and send again.
    await waitFor(() =>
      expect(useDraft.getState().text).toBe("The map is blank"),
    );
  });

  it("sends what's pressed while the screenshot's taken, once it's in, said once by the preview", async () => {
    const taken = await takeScreenshot();
    let done: (shot: Shot) => void = () => {};
    vi.mocked(takeScreenshot).mockReturnValueOnce(
      new Promise((resolve) => (done = resolve)),
    );
    const { user, onSent } = renderForm();
    await user.type(screen.getByLabelText("What happened?"), "It broke");
    await waitFor(() => expect(takeScreenshot).toHaveBeenCalledTimes(2));
    expect(screen.getAllByText(/Taking a screenshot/)).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Taking a screenshot…",
    );
    // Pressed before the picture's in: never dropped, and the copy stops
    // waiting for a pause in typing.
    await user.click(screen.getByRole("button", { name: "Send feedback" }));
    const options = vi.mocked(takeScreenshot).mock.calls[1]?.[0];
    expect(options?.hurry?.aborted).toBe(true);
    expect(screen.getByRole("button", { name: "Sending…" })).toBeDisabled();
    expect(api.send).not.toHaveBeenCalled();
    done(taken);
    await waitFor(() => expect(onSent).toHaveBeenCalled());
    expect(sent()).toMatchObject({
      text: "It broke",
      screenshot: { type: "image/webp", data: "UklGRg==" },
    });
    // Its "Sent" toast and Undo, gone before the next test looks.
    toast.dismiss();
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Undo" })).toBeNull(),
    );
  });

  it.each([
    ["its words are cleared", () => useDraft.getState().set({ text: "" })],
    ["it's turned into a pin", () => useDraft.getState().set({ mode: "pin" })],
  ])("lets go of a waiting Send when %s", async (_when, change) => {
    signedInAs(ADMIN);
    let done: (shot: Shot) => void = () => {};
    const taken = await takeScreenshot();
    vi.mocked(takeScreenshot).mockReturnValueOnce(
      new Promise((resolve) => (done = resolve)),
    );
    const { user, onSent } = renderForm();
    await user.type(screen.getByLabelText("What happened?"), "It broke");
    await waitFor(() => expect(takeScreenshot).toHaveBeenCalledTimes(2));
    await user.click(screen.getByRole("button", { name: "Send feedback" }));
    expect(screen.getByRole("button", { name: "Sending…" })).toBeDisabled();
    act(change);
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Sending…" })).toBeNull(),
    );
    // Words typed next aren't sent by the old press.
    act(() => useDraft.getState().set({ mode: "bug", text: "It broke again" }));
    await act(async () => done(taken));
    expect(
      await screen.findByRole("button", { name: "Send feedback" }),
    ).toBeEnabled();
    expect(api.send).not.toHaveBeenCalled();
    expect(onSent).not.toHaveBeenCalled();
  });

  it("keeps the image someone chose while the screenshot was still being taken", async () => {
    const page = await takeScreenshot();
    let finish: (shot: Shot) => void = () => {};
    vi.mocked(takeScreenshot).mockReturnValueOnce(
      new Promise<Shot>((resolve) => {
        finish = resolve;
      }),
    );
    const { user } = renderForm();
    await waitFor(() => expect(takeScreenshot).toHaveBeenCalledTimes(2));
    const chosen: Shot = { ...page, url: "blob:chosen", fromFile: true };
    vi.mocked(shotFromFile).mockResolvedValueOnce(chosen);
    await user.upload(
      screen.getByTestId("feedback-file"),
      new File(["x"], "mine.png", { type: "image/png" }),
    );
    expect(await screen.findByTestId("feedback-shot")).toHaveAttribute(
      "src",
      "blob:chosen",
    );
    await act(async () => finish({ ...page, url: "blob:page" }));
    expect(screen.getByTestId("feedback-shot")).toHaveAttribute(
      "src",
      "blob:chosen",
    );
  });

  it("stops the screenshot when it's closed, and takes one clean one when it opens again", async () => {
    vi.mocked(takeScreenshot).mockReturnValueOnce(new Promise(() => {}));
    renderForm();
    await waitFor(() => expect(takeScreenshot).toHaveBeenCalledTimes(1));
    const stopped = vi.mocked(takeScreenshot).mock.calls[0]?.[0]?.signal;
    expect(stopped?.aborted).toBe(false);
    cleanup();
    expect(stopped?.aborted).toBe(true);
    expect(useDraft.getState().shot.status).toBe("none");
    // Opened again: one new copy, not stopped, and the picture is its.
    renderForm();
    expect(await screen.findByTestId("feedback-shot")).toBeVisible();
    expect(takeScreenshot).toHaveBeenCalledTimes(2);
    expect(vi.mocked(takeScreenshot).mock.calls[1]?.[0]?.signal?.aborted).toBe(
      false,
    );
  });

  it("says what each check sends on the page, and keeps a tooltip for ⌘↵ alone", async () => {
    // docs/RULES.md §7: nothing is readable only on hover.
    signedInAs(STUDENT);
    const { user } = renderForm();
    await screen.findByTestId("feedback-shot");
    const tipped = [...document.querySelectorAll("[data-tooltip]")];
    expect(
      tipped
        .filter((el) => el.textContent?.trim())
        .map((el) => [el.textContent, el.hasAttribute("data-shortcut")]),
    ).toEqual([["Send feedback", true]]);
    const context = screen.getByTestId("feedback-context");
    expect(context.closest("[data-tooltip]")).toBeNull();
    expect(
      screen.getByText(/Never your links or other people's words\.$/),
    ).toBeVisible();
    expect(context).toHaveAccessibleDescription(
      /Never your links or other people's words\.$/,
    );
    expect(
      screen.getByTestId("feedback-screenshot"),
    ).toHaveAccessibleDescription(
      "With names, messages and block labels blacked out.",
    );
    // Off by default, and what that means is said before it's on.
    const reply = screen.getByTestId("feedback-reply");
    expect(reply).not.toBeChecked();
    expect(reply).toHaveAccessibleDescription(/we don't keep who sent it\.$/);
    await user.click(context);
    expect(context).toHaveAccessibleDescription(
      "Without this, bugs are harder for us to track down.",
    );
  });

  it("sends only what's checked", async () => {
    const { user, onSent } = renderForm();
    await user.click(screen.getByRole("radio", { name: "Suggest a feature" }));
    await user.click(screen.getByTestId("feedback-context"));
    await user.click(screen.getByTestId("feedback-screenshot"));
    await user.type(screen.getByLabelText("What would help?"), "Dark map");
    await user.click(screen.getByRole("button", { name: "Send feedback" }));
    await waitFor(() => expect(onSent).toHaveBeenCalled());
    expect(sent()).not.toHaveProperty("screenshot");
    expect(sent()).not.toHaveProperty("context");
    expect(sent()).not.toHaveProperty("expected");
    expect(sent().kind).toBe("idea");
  });

  it("offers a reply only when signed in, off by default", async () => {
    signedInAs(STUDENT);
    const { user, onSent } = renderForm();
    const reply = screen.getByTestId("feedback-reply");
    expect(reply).not.toBeChecked();
    await user.click(reply);
    await user.type(screen.getByLabelText("What happened?"), "Broke");
    await user.click(screen.getByTestId("feedback-screenshot"));
    await user.click(screen.getByRole("button", { name: "Send feedback" }));
    await waitFor(() => expect(onSent).toHaveBeenCalled());
    expect(sent().reply).toBe(true);
  });

  it("says so when someone has sent a lot", async () => {
    api.send.mockRejectedValue(new ApiCallError("rate-limited", 60));
    const { user, onSent } = renderForm();
    await user.click(screen.getByTestId("feedback-screenshot"));
    await user.type(screen.getByLabelText("What happened?"), "Again");
    await user.click(screen.getByRole("button", { name: "Send feedback" }));
    expect(
      await screen.findByText(
        "You've sent a lot of feedback in the last hour. Try again later.",
      ),
    ).toBeInTheDocument();
    expect(onSent).not.toHaveBeenCalled();
    // The words stay.
    expect(screen.getByLabelText("What happened?")).toHaveValue("Again");
  });

  it("gives admins Pin a note", async () => {
    signedInAs(ADMIN);
    const { user, onStartPin } = renderForm();
    await user.click(screen.getByRole("radio", { name: "Pin a note" }));
    await user.click(screen.getByTestId("feedback-show-pins"));
    expect(usePins.getState().visible).toBe(false);
    await user.click(
      screen.getByRole("button", { name: "Pick something to pin" }),
    );
    expect(onStartPin).toHaveBeenCalled();
    usePins.getState().setVisible(true);
  });

  describe("closed while it's sending", () => {
    /** Types, presses Send and closes; `settle` answers the send. */
    async function closedSending(text = "The map is blank") {
      let resolve: (sent: { id: string; undoToken: string }) => void = () => {};
      let reject: (error: Error) => void = () => {};
      const answer = new Promise((yes, no) => {
        resolve = yes;
        reject = no;
      });
      api.send.mockReturnValueOnce(answer);
      const closed = renderForm();
      await closed.user.click(screen.getByTestId("feedback-screenshot"));
      await closed.user.type(screen.getByLabelText("What happened?"), text);
      await closed.user.click(
        screen.getByRole("button", { name: "Send feedback" }),
      );
      await waitFor(() => expect(api.send).toHaveBeenCalledTimes(1));
      cleanup();
      return {
        onSent: closed.onSent,
        lands: () =>
          act(async () =>
            resolve({ id: `sent-${text}`, undoToken: "B".repeat(43) }),
          ),
        fails: () =>
          act(async () => reject(new ApiCallError("network", undefined))),
      };
    }
    afterEach(async () => {
      toast.dismiss();
      await waitFor(() =>
        expect(document.querySelector("[data-sonner-toast]")).toBeNull(),
      );
    });

    it("says so when it didn't send, there and on the sheet", async () => {
      const { fails } = await closedSending();
      wrap(null);
      await fails();
      expect(
        await screen.findByText("Your feedback didn't send"),
      ).toBeVisible();
      cleanup();
      renderForm();
      expect(
        screen.getByText("Couldn't send. Check your connection and try again."),
      ).toBeVisible();
      expect(screen.getByLabelText("What happened?")).toHaveValue(
        "The map is blank",
      );
      expect(
        screen.getByRole("button", { name: "Send feedback" }),
      ).toBeEnabled();
    });

    it("can't send a second copy from the sheet opened again, which closes once it's sent", async () => {
      const { lands, onSent } = await closedSending();
      const { user } = renderForm();
      expect(screen.getByRole("button", { name: "Sending…" })).toBeDisabled();
      await user.type(
        screen.getByLabelText("What happened?"),
        "{Control>}{Enter}{/Control}",
      );
      await lands();
      expect(api.send).toHaveBeenCalledTimes(1);
      expect(onSent).toHaveBeenCalledOnce();
      expect(useDraft.getState().text).toBe("");
    });

    it("keeps words typed since, and Undo puts the sent ones above them", async () => {
      const { lands, onSent } = await closedSending();
      const { user } = renderForm();
      const box = screen.getByLabelText("What happened?");
      await user.clear(box);
      await user.type(box, "Search is slow");
      await lands();
      expect(onSent).not.toHaveBeenCalled();
      expect(box).toHaveValue("Search is slow");
      expect(
        screen.getByRole("button", { name: "Send feedback" }),
      ).toBeEnabled();
      await user.click(await screen.findByRole("button", { name: "Undo" }));
      await waitFor(() =>
        expect(box).toHaveValue("The map is blank\n\nSearch is slow"),
      );
    });

    it("sends what was waiting for the screenshot, without it", async () => {
      vi.mocked(takeScreenshot).mockReturnValueOnce(new Promise(() => {}));
      const { user } = renderForm();
      await user.type(screen.getByLabelText("What happened?"), "It broke");
      await user.click(screen.getByRole("button", { name: "Send feedback" }));
      expect(api.send).not.toHaveBeenCalled();
      cleanup();
      await waitFor(() => expect(api.send).toHaveBeenCalledTimes(1));
      expect(sent().text).toBe("It broke");
      expect(sent()).not.toHaveProperty("screenshot");
      await waitFor(() => expect(useDraft.getState().text).toBe(""));
    });
  });

  it("keeps the words when it's closed and opened again", async () => {
    const first = renderForm();
    await first.user.type(screen.getByLabelText("What happened?"), "Half");
    cleanup();
    renderForm();
    expect(screen.getByLabelText("What happened?")).toHaveValue("Half");
  });
});
