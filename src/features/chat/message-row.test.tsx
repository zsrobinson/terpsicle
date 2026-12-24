import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatItem } from "~/core/chat";
import type { ChatMessageId } from "~/core/schema";
import {
  aChatAuthor,
  aChatMessage,
  aReplyPreview,
  FIXTURE_NOW,
} from "~/fixtures";
import { MOBILE_QUERY } from "~/hooks/use-media-query";
import { Toaster } from "~/ui/sonner";
import { TooltipProvider } from "~/ui/tooltip";
import {
  type MessageActions,
  MessageRow,
  SENDING_NOTE_AFTER_MS,
} from "./message-row";

const me = aChatAuthor({ directoryId: "tstudent", name: "Test Student" });
const noor = aChatAuthor();
const NOW = Date.parse(FIXTURE_NOW);

function actions(): MessageActions & Record<string, ReturnType<typeof vi.fn>> {
  return {
    reply: vi.fn(),
    jumpTo: vi.fn(),
    edit: vi.fn(async () => true),
    remove: vi.fn(),
    react: vi.fn(),
    retry: vi.fn(),
    discard: vi.fn(),
    report: vi.fn(),
  };
}

const wrap = (node: ReactNode) =>
  render(
    <TooltipProvider delayDuration={0}>
      {node}
      <Toaster />
    </TooltipProvider>,
  );

/** Messages in a room, which keeps the one whose tools a tap brought up. */
function Room({
  items,
  a,
  writable = true,
  help = false,
}: {
  items: ChatItem[];
  a: MessageActions;
  writable?: boolean;
  help?: boolean;
}) {
  const [toolsFor, setToolsFor] = useState<ChatMessageId | null>(null);
  return items.map((item) => (
    <MessageRow
      key={item.id}
      item={item}
      you={me}
      now={NOW}
      showHeader
      quote={item.replyPreview}
      writable={writable}
      help={help}
      actions={a}
      toolsShown={item.id === toolsFor}
      onTools={setToolsFor}
    />
  ));
}

function row<A extends MessageActions = ReturnType<typeof actions>>(
  item: ChatItem,
  a: A = actions() as unknown as A,
  writable = true,
  help = false,
) {
  wrap(<Room items={[item]} a={a} writable={writable} help={help} />);
  return { a, user: userEvent.setup() };
}

/** Pretends the window is as narrow as a phone, until restored. */
const narrowWindow = () =>
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query) =>
      ({
        matches: query === MOBILE_QUERY,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList,
  );

// "Frequently used" is per device: each test starts on a fresh one.
beforeEach(() => localStorage.clear());

describe("MessageRow", () => {
  it("shows what someone wrote as plain text, never HTML", () => {
    row(aChatMessage({ text: "<b>bold</b> <img src=x onerror=alert(1)>" }));
    const article = screen.getByRole("article");
    expect(article).toHaveTextContent(
      "<b>bold</b> <img src=x onerror=alert(1)>",
    );
    expect(article.querySelector("b, img[src='x']")).toBeNull();
    expect(within(article).getByText(noor.name)).toBeInTheDocument();
  });

  it("has the toolbar's sliding hover only while you're at the message", async () => {
    const { user } = row(aChatMessage({ text: "hi" }));
    const article = screen.getByRole("article");
    const fills = () => article.querySelectorAll("[data-glide-fill]").length;
    expect(fills()).toBe(0);
    await user.hover(article);
    expect(fills()).toBe(1);
    await user.unhover(article);
    expect(fills()).toBe(0);
    // And for the keyboard, whose focus shows the toolbar too.
    act(() => article.focus());
    expect(fills()).toBe(1);
    act(() => article.blur());
    expect(fills()).toBe(0);
  });

  it("makes links clickable, opening in a new tab, and leaves the rest as text", () => {
    row(
      aChatMessage({
        text: "notes: docs.google.com/document/d/abc and <b>not html</b>",
      }),
    );
    const link = screen.getByRole("link", {
      name: "docs.google.com/document/d/abc",
    });
    expect(link).toHaveAttribute(
      "href",
      "https://docs.google.com/document/d/abc",
    );
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer nofollow ugc");
    const article = screen.getByRole("article");
    expect(article).toHaveTextContent("and <b>not html</b>");
    expect(article.querySelector("b")).toBeNull();
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("keeps a deleted message's place as a tombstone, with nothing to do on it", () => {
    row(
      aChatMessage({
        author: me,
        text: "",
        deleted: true,
      }),
    );
    const article = screen.getByRole("article");
    expect(
      within(article).getByText("Message deleted by author"),
    ).toBeInTheDocument();
    expect(within(article).getByText(me.name)).toBeInTheDocument();
    // No edit, delete, react, reply or report, a right click included.
    fireEvent.contextMenu(article);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(
      within(article).queryByRole("button", {
        name: /Delete|Edit|More|Reply/,
      }),
    ).toBeNull();
  });

  it("opens its actions on a right click: react, reply, copy, copy link, and delete for your own", async () => {
    const { a, user } = row(aChatMessage({ author: me, text: "see you at 7" }));
    fireEvent.contextMenu(screen.getByRole("article"));
    const menu = await screen.findByRole("menu");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((i) => i.textContent),
    ).toEqual(["React", "Reply", "Copy text", "Copy link", "Edit", "Delete"]);
    await user.click(within(menu).getByRole("menuitem", { name: "Copy link" }));
    // user-event puts its own clipboard in place: read the link back from it.
    expect(await navigator.clipboard.readText()).toBe(
      `${window.location.origin}/chat/CMSC351/everyone?message=msg_fixture_01`,
    );
    fireEvent.contextMenu(screen.getByRole("article"));
    await user.click(await screen.findByRole("menuitem", { name: "Delete" }));
    expect(a.remove).toHaveBeenCalled();
  });

  it("only says a link was copied when it was", async () => {
    // The last test's note.
    toast.dismiss();
    const { user } = row(aChatMessage({ author: me, text: "see you at 7" }));
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValueOnce(
      new Error("blocked"),
    );
    fireEvent.contextMenu(screen.getByRole("article"));
    await user.click(
      await screen.findByRole("menuitem", { name: "Copy link" }),
    );
    expect(await screen.findByText(/^Couldn't copy/)).toBeInTheDocument();
    expect(screen.queryByText("Link copied")).toBeNull();
  });

  it("offers Report, not Delete, on someone else's, and no menu on a tombstone", async () => {
    const { user } = row(aChatMessage({ author: noor }));
    fireEvent.contextMenu(screen.getByRole("article"));
    const menu = await screen.findByRole("menu");
    expect(within(menu).queryByRole("menuitem", { name: "Delete" })).toBeNull();
    const report = within(menu).getByRole("menuitem", { name: "Report" });
    // A submenu of reasons, from the keyboard as a submenu goes.
    expect(report).toHaveAttribute("aria-haspopup", "menu");
    report.focus();
    await user.keyboard("{ArrowRight}");
    expect(
      await screen.findByRole("menuitem", { name: "Harassment or hate" }),
    ).toBeInTheDocument();
  });

  it("marks a message that wasn't posted for its author: yellow, with one plain line", () => {
    row(
      aChatMessage({
        author: me,
        moderation: { state: "held", reason: "flagged" },
      }),
    );
    expect(screen.getByTestId("held-note")).toHaveTextContent(
      "Not posted: it looks like it isn't allowed in Chat.",
    );
    expect(screen.getByTestId("held-note")).toHaveClass("text-warn");
    // The warn tokens, never red, and the text itself stays readable.
    const article = screen.getByRole("article");
    expect(article).toHaveAttribute("data-held");
    expect(article).toHaveClass("bg-warn-soft");
    expect(article.className).not.toMatch(/error|red/);
    expect(article.querySelector("[data-message-body]")).not.toHaveClass(
      "text-muted",
    );
  });

  it("shows its writer the help line under a message that touched on self-harm: quiet, posted, with where to get help", () => {
    row(
      aChatMessage({ author: me, text: "honestly not doing great" }),
      actions(),
      true,
      true,
    );
    const line = screen.getByTestId("help-line");
    expect(line).toHaveTextContent(
      "If you're going through something hard, in the US you can call or text 988, the Suicide & Crisis Lifeline, any time, or reach out to UMD's Counseling Center. Only you see this.",
    );
    // Painted over in feedback screenshots, like your words; the room's
    // status line reads it out, so the log doesn't as well.
    expect(line).toHaveAttribute("data-private");
    expect(line).toHaveAttribute("aria-live", "off");
    const lifeline = within(line).getByRole("link", {
      name: "Suicide & Crisis Lifeline",
    });
    expect(lifeline).toHaveAttribute("href", "https://988lifeline.org");
    expect(lifeline).toHaveAttribute("target", "_blank");
    expect(
      within(line).getByRole("link", { name: "UMD's Counseling Center" }),
    ).toHaveAttribute("href", "https://counseling.umd.edu");
    // Both are in the tab order, and say where they go when focused.
    for (const link of within(line).getAllByRole("link"))
      expect(link).not.toHaveAttribute("tabindex", "-1");
    // Not a warning: the message is posted, untinted, with no "not posted" line.
    const article = screen.getByRole("article");
    expect(article).not.toHaveAttribute("data-held");
    expect(screen.queryByTestId("held-note")).toBeNull();
  });

  it("never shows the help line under someone else's message", () => {
    row(aChatMessage({ text: "rough week" }), actions(), true, true);
    expect(screen.queryByTestId("help-line")).toBeNull();
  });

  it("shows no help line under a message of yours that wasn't posted", () => {
    row(
      aChatMessage({
        author: me,
        moderation: { state: "held", reason: "flagged" },
      }),
      actions(),
      true,
      true,
    );
    expect(screen.queryByTestId("help-line")).toBeNull();
    expect(screen.getByTestId("held-note")).toBeInTheDocument();
  });

  it("marks nobody else's message as held, and none that's visible", () => {
    row(aChatMessage({ author: me }));
    expect(screen.getByRole("article")).not.toHaveAttribute("data-held");
    expect(screen.getByRole("article")).not.toHaveClass("bg-warn-soft");
  });

  it("shows a message being checked as sent, with nothing about checking", () => {
    row(
      aChatMessage({
        author: me,
        text: "anyone at office hours?",
        moderation: { state: "held", reason: "checking" },
      }),
    );
    expect(screen.queryByTestId("held-note")).toBeNull();
    expect(screen.queryByText(/check/i)).toBeNull();
    expect(
      screen.getByRole("article").querySelector("[data-message-body]"),
    ).not.toHaveClass("text-muted");
  });

  it("says a message offline waits, at once", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    row({
      ...aChatMessage({ id: "local-q3", author: me }),
      local: { req: "q3", state: "sending" },
    });
    expect(screen.getByText("Sends when you're back online")).toBeVisible();
    vi.restoreAllMocks();
  });

  it("says Sending… only when a send is slow", () => {
    vi.useFakeTimers();
    try {
      row({
        ...aChatMessage({
          id: "local-q2",
          author: me,
          moderation: { state: "held", reason: "checking" },
        }),
        local: { req: "q2", state: "sending" },
      });
      expect(screen.queryByText("Sending…")).toBeNull();
      act(() => {
        vi.advanceTimersByTime(SENDING_NOTE_AFTER_MS);
      });
      expect(screen.getByText("Sending…")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("offers a refused send again, in words and not in red", async () => {
    const { a, user } = row({
      ...aChatMessage({
        id: "local-q1",
        author: me,
        moderation: { state: "held", reason: "checking" },
      }),
      local: { req: "q1", state: "failed", error: "slow-down" },
    });
    expect(screen.getByRole("status")).toHaveTextContent(
      "You're sending fast. Try again in a moment.",
    );
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(a.retry).toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Discard" }));
    expect(a.discard).toHaveBeenCalled();
  });

  it("toggles your reaction, and says who reacted", async () => {
    const { a, user } = row(
      aChatMessage({
        reactions: { "👍": ["tstudent", "noorh"], "👀": ["noorh"] },
      }),
    );
    const thumbs = screen.getByRole("button", {
      name: "👍, 2 reactions, you reacted",
    });
    expect(thumbs).toHaveAttribute("aria-pressed", "true");
    // Its tooltip says who, in words.
    expect(thumbs).toHaveAttribute("data-tooltip");
    await user.click(thumbs);
    expect(a.react).toHaveBeenCalledWith(expect.anything(), "👍", false);
    await user.click(screen.getByRole("button", { name: "👀, 1 reaction" }));
    expect(a.react).toHaveBeenCalledWith(expect.anything(), "👀", true);
    // After the last chip, a way to add another.
    expect(screen.getByRole("button", { name: "Add reaction" })).toBeVisible();
  });

  it("reacts from its long-press menu with your frequent emoji, and takes yours back", async () => {
    const { a, user } = row(
      aChatMessage({ author: noor, reactions: { "👍": ["tstudent"] } }),
    );
    fireEvent.contextMenu(screen.getByRole("article"));
    const react = await screen.findByRole("menuitem", { name: "React" });
    expect(react).toHaveAttribute("aria-haspopup", "menu");
    react.focus();
    await user.keyboard("{ArrowRight}");
    // Yours says so, and choosing it takes it back.
    expect(
      await screen.findByRole("menuitem", { name: /^👍/ }),
    ).toHaveTextContent("Yours");
    await user.click(screen.getByRole("menuitem", { name: /^😂/ }));
    expect(a.react).toHaveBeenCalledWith(expect.anything(), "😂", true);
  });

  it("picks any emoji from the picker: search, arrows and Enter", async () => {
    const { a, user } = row(aChatMessage({ author: noor }));
    await user.click(screen.getByRole("button", { name: "React" }));
    const search = await screen.findByRole("searchbox", {
      name: "Search emoji",
    });
    // Frequently used comes first, starting with the five from before.
    const frequent = screen.getByRole("group", { name: "Frequently used" });
    expect(
      within(frequent)
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual(["👍", "✅", "👀", "😂", "❓"]);
    await user.type(search, "party popper");
    await user.keyboard("{Enter}");
    expect(a.react).toHaveBeenCalledWith(expect.anything(), "🎉", true);
    // It's remembered for next time, first.
    await user.click(screen.getByRole("button", { name: "React" }));
    const again = await screen.findByRole("group", { name: "Frequently used" });
    expect(within(again).getAllByRole("option")[0]).toHaveTextContent("🎉");
  });

  it("says when a message has all the reactions it can hold", async () => {
    const twelve = Object.fromEntries(
      [
        "😀",
        "😃",
        "😄",
        "😁",
        "😆",
        "😅",
        "🤣",
        "😂",
        "🙂",
        "🙃",
        "😉",
        "👍",
      ].map((emoji) => [emoji, ["noorh"]]),
    );
    const { user } = row(aChatMessage({ author: noor, reactions: twelve }));
    await user.click(screen.getByRole("button", { name: "React" }));
    expect(
      await screen.findByText("This message has all 12 reactions it can hold"),
    ).toBeVisible();
    expect(screen.queryByRole("searchbox")).toBeNull();
  });

  it("replies from its hover action and its right-click menu", async () => {
    const { a, user } = row(aChatMessage({ text: "anyone at office hours?" }));
    const reply = screen.getByRole("button", { name: "Reply" });
    // It has a tooltip, as every control does (e2e/tooltips.spec.ts).
    expect(reply).toHaveAttribute("data-tooltip");
    await user.click(reply);
    expect(a.reply).toHaveBeenCalledWith(
      expect.objectContaining({ id: "msg_fixture_01" }),
    );
    fireEvent.contextMenu(screen.getByRole("article"));
    await user.click(await screen.findByRole("menuitem", { name: "Reply" }));
    expect(a.reply).toHaveBeenCalledTimes(2);
  });

  it("quotes what a reply answers, and the quote jumps to it", async () => {
    const { a, user } = row(
      aChatMessage({
        id: "msg_fixture_02",
        replyTo: "msg_fixture_01",
        replyPreview: aReplyPreview({
          id: "msg_fixture_01",
          authorName: "Sam Park",
          text: "is the midterm cumulative?",
        }),
        text: "yes, all of it",
      }),
    );
    const quote = screen.getByRole("button", {
      name: "Jump to Sam Park's message: is the midterm cumulative?",
    });
    expect(quote).toHaveTextContent("Sam Parkis the midterm cumulative?");
    // Plain text: the quote's words are never HTML.
    expect(quote.querySelector("b")).toBeNull();
    await user.click(quote);
    expect(a.jumpTo).toHaveBeenCalledWith("msg_fixture_01");
  });

  it("says when what a reply answers is gone, with nowhere to jump", () => {
    row(
      aChatMessage({
        replyTo: "msg_fixture_00",
        replyPreview: {
          id: "msg_fixture_00",
          authorName: "",
          text: "",
          deleted: true,
        },
      }),
    );
    expect(
      screen.getByText("Original message was deleted"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Jump to/ })).toBeNull();
  });

  it("heads a message with its day and time, as Discord does", () => {
    row(aChatMessage({ createdAt: FIXTURE_NOW }));
    const time = screen.getByRole("article").querySelector("time");
    expect(time?.textContent).toMatch(/^Today at \d{1,2}:\d{2}(am|pm)$/);
    expect(time).toHaveAttribute("dateTime", FIXTURE_NOW);
  });

  it("reports someone else's message in one choice of reason, with no form", async () => {
    const { a, user } = row(aChatMessage());
    await user.click(screen.getByRole("button", { name: "More" }));
    const report = await screen.findByRole("menuitem", { name: "Report" });
    report.focus();
    await user.keyboard("{ArrowRight}");
    // Abuse only, in the menu's order.
    const reasons = [
      "Harassment or hate",
      "A threat",
      "Sexual content",
      "Spam",
      "Someone's private info",
      "Something else",
    ];
    for (const name of reasons)
      expect(await screen.findByRole("menuitem", { name })).toBeInTheDocument();
    const first = screen.getByRole("menuitem", { name: "Harassment or hate" });
    await waitFor(() => expect(first).toHaveFocus());
    await user.keyboard("{ArrowDown}{Enter}");
    expect(a.report).toHaveBeenCalledWith(expect.anything(), "threat");
    expect(screen.queryByRole("form")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("says an edit saved offline is waiting, and Cancel takes that one back", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    let signal: AbortSignal | undefined;
    const acts = {
      ...actions(),
      edit: vi.fn((_item: ChatItem, _text: string, given?: AbortSignal) => {
        signal = given;
        return new Promise<boolean>(() => {});
      }),
    };
    const { user } = row(aChatMessage({ author: me }), acts);
    await user.click(screen.getByRole("button", { name: "More" }));
    await user.click(await screen.findByRole("menuitem", { name: "Edit" }));
    await user.type(
      screen.getByRole("textbox", { name: "Edit your message" }),
      " and more{Enter}",
    );
    expect(screen.getByText("Saves when you're back online")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(signal?.aborted).toBe(true);
    vi.restoreAllMocks();
  });

  it("offers no Edit on your message once reports hid it", async () => {
    const { user } = row(
      aChatMessage({
        author: me,
        moderation: { state: "held", reason: "reported" },
      }),
    );
    expect(screen.getByTestId("held-note")).toHaveTextContent(
      "Hidden after reports from several people. Only you can see it.",
    );
    await user.click(screen.getByRole("button", { name: "More" }));
    expect(
      await screen.findByRole("menuitem", { name: "Delete" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Edit" })).toBeNull();
  });

  it("edits and deletes your own message, and never offers to report it", async () => {
    const { a, user } = row(aChatMessage({ author: me, text: "see you at 6" }));
    await user.click(screen.getByRole("button", { name: "More" }));
    expect(screen.queryByRole("menuitem", { name: "Report" })).toBeNull();
    await user.click(await screen.findByRole("menuitem", { name: "Edit" }));
    // Saved as it was, it isn't an edit.
    await user.type(
      screen.getByRole("textbox", { name: "Edit your message" }),
      "{Enter}",
    );
    expect(a.edit).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "More" }));
    await user.click(await screen.findByRole("menuitem", { name: "Edit" }));
    const field = screen.getByRole<HTMLTextAreaElement>("textbox", {
      name: "Edit your message",
    });
    // Gone on from the end: a phone put new words before the old ones.
    expect(field.selectionStart).toBe("see you at 6".length);
    await user.clear(field);
    await user.type(field, "see you at 7{Enter}");
    expect(a.edit).toHaveBeenCalledWith(
      expect.anything(),
      "see you at 7",
      expect.any(AbortSignal),
    );

    await user.click(screen.getByRole("button", { name: "More" }));
    await user.click(await screen.findByRole("menuitem", { name: "Delete" }));
    expect(a.remove).toHaveBeenCalled();
  });

  it("gives focus back to the message after an edit by keyboard", async () => {
    const { user } = row(aChatMessage({ author: me, text: "see you at 6" }));
    const edit = async (keys: string) => {
      await user.click(screen.getByRole("button", { name: "More" }));
      await user.click(await screen.findByRole("menuitem", { name: "Edit" }));
      await user.type(
        screen.getByRole("textbox", { name: "Edit your message" }),
        keys,
      );
      await waitFor(() => expect(screen.getByRole("article")).toHaveFocus());
    };
    await edit("{Escape}");
    await edit("!{Enter}");
  });

  it("leaves out reacting and replying where you can't write", () => {
    row(aChatMessage(), actions(), false);
    expect(screen.queryByRole("button", { name: "React" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reply" })).toBeNull();
    expect(screen.getByRole("button", { name: "More" })).toBeInTheDocument();
  });

  it("opens its actions with a press in a window as narrow as a phone, never one on the quote", async () => {
    const narrow = narrowWindow();
    const quote = aReplyPreview();
    const { a, user } = row(
      aChatMessage({ text: "me too", replyTo: quote.id, replyPreview: quote }),
    );
    const toolbar = screen.getByRole("button", { name: "More" }).parentElement;
    await user.click(screen.getByRole("button", { name: /^Jump to/ }));
    expect(a.jumpTo).toHaveBeenCalledWith(quote.id);
    expect(toolbar).toHaveClass("hidden");
    await user.click(screen.getByText("me too"));
    expect(toolbar).not.toHaveClass("hidden");
    narrow.mockRestore();
  });

  it("on a phone, shows one message's tools at a time, and puts them away once its menu has done its job", async () => {
    const narrow = narrowWindow();
    wrap(
      <Room
        items={[
          aChatMessage({ id: "m1", text: "anyone at the review?" }),
          aChatMessage({ id: "m2", text: "on my way" }),
        ]}
        a={actions()}
      />,
    );
    const user = userEvent.setup();
    const [first, second] = screen
      .getAllByRole("button", { name: "More" })
      .map((more) => more.parentElement);
    await user.click(screen.getByText("anyone at the review?"));
    expect(first).not.toHaveClass("hidden");
    expect(second).toHaveClass("hidden");
    // Another message's tools take their place.
    await user.click(screen.getByText("on my way"));
    expect(first).toHaveClass("hidden");
    expect(second).not.toHaveClass("hidden");
    // Its menu, once something in it is picked, takes them away too.
    await user.click(
      within(second as HTMLElement).getByRole("button", { name: "More" }),
    );
    await user.click(
      await screen.findByRole("menuitem", { name: "Copy text" }),
    );
    await waitFor(() => expect(second).toHaveClass("hidden"));
    expect(first).toHaveClass("hidden");
    narrow.mockRestore();
  });
});
