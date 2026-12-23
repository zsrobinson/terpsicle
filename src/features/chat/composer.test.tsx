import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHAT_TEXT_MAX } from "~/core/schema";
import { TooltipProvider } from "~/ui/tooltip";
import { ANSWERS_HINT, Composer, ROOM_RULE } from "./composer";
import { forgetUnsent, putBack, useReplyIn } from "./unsent";

const ROOM = "202701:CMSC351";

const MEMBERS = [
  { directoryId: "hlee", name: "Hannah Lee" },
  { directoryId: "hkim", name: "Hannah Kim" },
  { directoryId: "oali", name: "Omar Ali" },
];

/** The message a reply answers. */
const NOOR = {
  id: "msg-0000001",
  createdAt: "2026-09-25T12:00:00.000Z",
  name: "Noor Haddad",
};

function composer(
  disabledReason: string | null = null,
  loadMembers?: () => Promise<typeof MEMBERS>,
) {
  const onSend = vi.fn();
  const onTyping = vi.fn();
  const { unmount } = render(
    <TooltipProvider delayDuration={0}>
      <Composer
        room={ROOM}
        label="Message CMSC351 · everyone"
        placeholder="Message CMSC351 · everyone"
        disabledReason={disabledReason}
        onSend={onSend}
        onTyping={onTyping}
        {...(loadMembers ? { loadMembers } : {})}
      />
    </TooltipProvider>,
  );
  return { onSend, onTyping, unmount, user: userEvent.setup() };
}

describe("Composer", () => {
  afterEach(forgetUnsent);
  beforeEach(() => localStorage.removeItem("terpsicle:chat-answers-hint-seen"));

  it("sends on Enter, keeps Shift+Enter for a new line, and says you're typing", async () => {
    const { onSend, onTyping, user } = composer();
    const field = screen.getByRole("textbox", {
      name: "Message CMSC351 · everyone",
    });
    await user.type(field, "quiz on{Shift>}{Enter}{/Shift}friday?");
    expect(onTyping).toHaveBeenCalled();
    expect(onSend).not.toHaveBeenCalled();
    await user.keyboard("{Enter}");
    expect(onSend).toHaveBeenCalledWith("quiz on\nfriday?", null);
    expect(field).toHaveValue("");
  });

  it("says the posting note under the field, but not while a phone's keyboard is up or someone's typing", () => {
    const at = (props: { writing?: boolean; typing?: string }) => (
      <TooltipProvider delayDuration={0}>
        <Composer
          room={ROOM}
          label="Message CMSC351 · everyone"
          placeholder="Message CMSC351 · everyone"
          disabledReason={null}
          onSend={() => {}}
          onTyping={() => {}}
          note={ROOM_RULE}
          {...props}
        />
      </TooltipProvider>
    );
    const { rerender } = render(at({}));
    expect(screen.getByText(ROOM_RULE)).toBeVisible();
    rerender(at({ writing: true }));
    expect(screen.queryByText(ROOM_RULE)).toBeNull();
    rerender(at({ typing: "Noor is typing…" }));
    expect(screen.queryByText(ROOM_RULE)).toBeNull();
  });

  it("says who you're replying to, and × or Esc takes the reply back", async () => {
    const { onSend, user } = composer();
    const { result } = renderHook(() => useReplyIn(ROOM));
    const reply = () => act(() => result.current[1](NOOR));
    reply();
    expect(screen.getByTestId("replying-to")).toHaveTextContent(
      "Replying to Noor Haddad",
    );
    // The field takes focus, named for the reply.
    const field = screen.getByRole("textbox", { name: "Reply to Noor Haddad" });
    expect(field).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.queryByTestId("replying-to")).toBeNull();
    reply();
    const cancel = screen.getByRole("button", { name: "Cancel reply" });
    await user.hover(cancel);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "Cancel reply",
    );
    await user.click(cancel);
    expect(screen.queryByTestId("replying-to")).toBeNull();
    // Taken back, the next one answers nothing.
    await user.keyboard("ok{Enter}");
    expect(onSend).toHaveBeenLastCalledWith("ok", null);
    reply();
    await user.keyboard("thanks{Enter}");
    expect(onSend).toHaveBeenLastCalledWith("thanks", "msg-0000001");
    expect(screen.queryByTestId("replying-to")).toBeNull();
  });

  it("keeps a reply you haven't sent with its words, and leaves focus alone when you're back", async () => {
    const { unmount, user } = composer();
    const { result } = renderHook(() => useReplyIn(ROOM));
    act(() => result.current[1](NOOR));
    await user.keyboard("same here");
    unmount();
    composer();
    expect(screen.getByTestId("replying-to")).toHaveTextContent("Noor Haddad");
    const field = screen.getByRole("textbox", { name: "Reply to Noor Haddad" });
    expect(field).toHaveValue("same here");
    expect(field).not.toHaveFocus();
  });

  it("leaves an input method's Enter to it, in Safari too", () => {
    const { onSend } = composer();
    const field = screen.getByRole("textbox");
    fireEvent.change(field, { target: { value: "数学" } });
    // Safari's: the composition has ended, and only the keyCode says so.
    fireEvent.keyDown(field, { key: "Enter", keyCode: 229 });
    fireEvent.keyDown(field, { key: "Enter", isComposing: true });
    expect(onSend).not.toHaveBeenCalled();
    fireEvent.keyDown(field, { key: "Enter", keyCode: 13 });
    expect(onSend).toHaveBeenCalledWith("数学", null);
  });

  it("won't send past the limit, and says by how much", async () => {
    putBack(null, ROOM, "a".repeat(CHAT_TEXT_MAX + 2), null);
    const { onSend, user } = composer();
    expect(screen.getByText("2 too many")).toBeVisible();
    const field = screen.getByRole("textbox");
    await user.click(field);
    await user.keyboard("{Enter}");
    await user.click(screen.getByRole("button", { name: "Send" }));
    expect(onSend).not.toHaveBeenCalled();
    expect(field).toHaveValue("a".repeat(CHAT_TEXT_MAX + 2));
  });

  it("won't send nothing", async () => {
    const { onSend, user } = composer();
    const send = screen.getByRole("button", { name: "Send" });
    expect(send).toHaveAttribute("aria-disabled", "true");
    await user.click(send);
    await user.type(screen.getByRole("textbox"), "   {Enter}");
    expect(onSend).not.toHaveBeenCalled();
  });

  it("never says a message will be checked", async () => {
    const { user } = composer();
    for (const text of [
      "text me at 301-555-0199",
      "found a chink in his argument",
      "notes: https://docs.google.com/document/d/abc",
    ]) {
      await user.clear(screen.getByRole("textbox"));
      await user.type(screen.getByRole("textbox"), text);
      expect(screen.queryByRole("status")).toBeNull();
      expect(screen.queryByText(/check|a person/i)).toBeNull();
    }
  });

  it("nudges once about graded answers, and still sends", async () => {
    const { onSend, user } = composer();
    const field = screen.getByRole("textbox");
    await user.type(field, "here are the answers to hw 3");
    expect(screen.getByRole("status")).toHaveTextContent(ANSWERS_HINT);
    await user.keyboard("{Enter}");
    expect(onSend).toHaveBeenCalledWith("here are the answers to hw 3", null);
    await user.type(field, "quiz 4: 1. B 2. C 3. A 4. D");
    expect(screen.queryByRole("status")).toBeNull();
    // Remembered for this browser.
    expect(localStorage.getItem("terpsicle:chat-answers-hint-seen")).toBe("1");
    // A plain fact, not a lecture (the owner, 2026-09-28).
    expect(ANSWERS_HINT).toMatch(/your name/i);
    expect(ANSWERS_HINT).not.toMatch(/please|helps more|safe|don't/i);
  });

  it("shows why you can't write, instead of a field", () => {
    composer(
      "This room is read-only now. You can still read everything in it.",
    );
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByText(/read-only now/)).toBeInTheDocument();
  });

  describe("@-mentions", () => {
    it("offers the room's members after an @, and writes the full name", async () => {
      const load = vi.fn(async () => MEMBERS);
      const { onSend, user } = composer(null, load);
      const field = screen.getByRole("textbox");
      await user.type(field, "hi ");
      expect(load).not.toHaveBeenCalled();
      await user.type(field, "@han");
      const list = await screen.findByRole("listbox", {
        name: "Mention someone in this room",
      });
      expect(load).toHaveBeenCalledOnce();
      const options = screen.getAllByRole("option");
      expect(options.map((o) => o.textContent)).toEqual([
        "Hannah Lee",
        "Hannah Kim",
      ]);
      expect(options[0]).toHaveAttribute("aria-selected", "true");
      expect(field).toHaveAttribute("aria-activedescendant", options[0]?.id);
      // One fill marks who Enter picks, and follows the arrows and the pointer.
      expect(list.querySelectorAll("[data-glide-fill]")).toHaveLength(1);
      expect(options[0]).toHaveAttribute("data-state", "previewed");
      // Enter picks rather than sends.
      await user.keyboard("{ArrowDown}{Enter}");
      expect(onSend).not.toHaveBeenCalled();
      expect(list).not.toBeInTheDocument();
      expect(field).toHaveValue("hi @Hannah Kim ");
      await user.type(field, "see you there{Enter}");
      expect(onSend).toHaveBeenCalledWith("hi @Hannah Kim see you there", null);
    });

    it("marks who Enter picks, where the pointer is and then as you type on", async () => {
      const { user } = composer(null, async () => MEMBERS);
      const field = screen.getByRole("textbox");
      await user.type(field, "@ha");
      const list = await screen.findByRole("listbox");
      const marked = () =>
        [...list.querySelectorAll('[data-state="previewed"]')].map(
          (o) => o.textContent,
        );
      const kim = screen.getByRole("option", { name: "Hannah Kim" });
      fireEvent.pointerMove(kim, { pointerType: "touch", clientY: 40 });
      expect(marked()).toEqual(["Hannah Lee"]);
      for (const [y, pointerType] of ["mouse", "pen"].entries()) {
        fireEvent.pointerMove(kim, { pointerType, clientY: 50 + y });
        expect(marked()).toEqual(["Hannah Kim"]);
        await user.type(field, y === 0 ? "n" : "{Backspace}");
        expect(marked()).toEqual(["Hannah Lee"]);
      }
      await user.keyboard("{Enter}");
      expect(field).toHaveValue("@Hannah Lee ");
    });

    it("picks with a click, and closes on Esc until the next @", async () => {
      const { user } = composer(null, async () => MEMBERS);
      const field = screen.getByRole("textbox");
      await user.type(field, "@o");
      await user.click(await screen.findByRole("option", { name: "Omar Ali" }));
      expect(field).toHaveValue("@Omar Ali ");
      await user.type(field, "and @h");
      await screen.findByRole("listbox");
      await user.keyboard("{Escape}");
      expect(screen.queryByRole("listbox")).toBeNull();
      await user.type(field, " @h");
      expect(await screen.findByRole("listbox")).toBeInTheDocument();
    });

    it("offers members again for an @ where the last one was picked or closed", async () => {
      const { onSend, user } = composer(null, async () => MEMBERS);
      const field = screen.getByRole("textbox");
      await user.type(field, "@o");
      await screen.findByRole("listbox");
      await user.keyboard("{Enter}thanks{Enter}");
      expect(onSend).toHaveBeenCalledWith("@Omar Ali thanks", null);
      await user.type(field, "@h");
      expect(await screen.findByRole("listbox")).toBeInTheDocument();
      await user.keyboard("{Escape}");
      expect(screen.queryByRole("listbox")).toBeNull();
      await user.clear(field);
      await user.type(field, "@h");
      expect(await screen.findByRole("listbox")).toBeInTheDocument();
    });

    it("stays out of the way with no match, or without members", async () => {
      const { onSend, user } = composer(null, async () => MEMBERS);
      const field = screen.getByRole("textbox");
      await user.type(field, "@zed");
      expect(screen.queryByRole("listbox")).toBeNull();
      await user.keyboard("{Enter}");
      expect(onSend).toHaveBeenCalledWith("@zed", null);
    });
  });
});
