import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { roomsForCourse } from "~/core/chat";
import type { ChatLatestMessage } from "~/core/schema";
import { aChatAuthor, aCourse, FIXTURE_NOW } from "~/fixtures";
import { TooltipProvider } from "~/ui/tooltip";
import { RoomRow } from "./room-row";

const room = roomsForCourse("202608", aCourse()).course;

function rowWith(latest: ChatLatestMessage | null | undefined) {
  render(
    <TooltipProvider delayDuration={0}>
      <RoomRow
        room={room}
        latest={latest}
        lastMessageAt={FIXTURE_NOW}
        now={FIXTURE_NOW}
        onOpen={() => {}}
      />
    </TooltipProvider>,
  );
}

describe("RoomRow's second line", () => {
  it("is a bar while the room's newest message is on its way", () => {
    rowWith(undefined);
    expect(document.querySelector("[data-latest-loading]")).toBeInTheDocument();
  });

  it("says who wrote the newest message, and what", () => {
    rowWith({
      id: "msg_fixture_01",
      room: room.id,
      author: aChatAuthor(),
      text: "anyone get 3b?",
      deleted: false,
      createdAt: FIXTURE_NOW,
    });
    expect(screen.getByText(/anyone get 3b\?/)).toBeInTheDocument();
  });

  it("isn't there once the answer came back without one, never a bar that doesn't fill", () => {
    // The unread counts say a message came; its room no longer has it (the
    // term's messages are gone, or a preview's rooms start empty).
    rowWith(null);
    expect(document.querySelector("[data-latest-loading]")).toBeNull();
    // One line, never a second line of nothing (review round 18: 54px rows
    // over an empty line). The list waits for the answer before it draws
    // (./room-list), so the row doesn't go 50 → 36px (round 16) either.
    expect(document.querySelector("[data-room-row]")?.textContent).not.toMatch(
      /\u00a0/,
    );
  });
});

// Review round 15 (docs/RULES.md, R-C): an unread row with no second line
// stacked its dot under its time, 14px taller, so reading it moved every
// row below. The mark sits on the time's line, so a row is one height read
// or unread.
describe("RoomRow's unread mark", () => {
  for (const unread of [1, 5])
    it(`sits on its time's line, never under it (${unread} unread)`, () => {
      render(
        <TooltipProvider delayDuration={0}>
          <RoomRow
            room={room}
            // A room with a message: its time shows (round 19: a room's
            // time is its newest message's, never the unread counts').
            latest={{
              id: "msg_fixture_01",
              room: room.id,
              author: aChatAuthor(),
              text: "anyone get 3b?",
              deleted: false,
              createdAt: FIXTURE_NOW,
            }}
            lastMessageAt={FIXTURE_NOW}
            now={FIXTURE_NOW}
            unread={unread}
            onOpen={() => {}}
          />
        </TooltipProvider>,
      );
      const mark = document.querySelector("[data-unread-mark]");
      const time = document.querySelector("time");
      if (!mark || !time) throw new Error("no mark or time");
      const line = time.parentElement;
      expect(line?.contains(mark)).toBe(true);
      // One line: a row of the two, not a column.
      expect(line?.className).not.toMatch(/\bflex-col\b/);
      expect(line?.className).toMatch(/\bitems-center\b/);
      // Never taller than the time's 20px line.
      expect(mark.className).not.toMatch(/\bmt-|\bpy-[1-9]/);
    });
});

// Review round 17: every row was 54px, a room with no messages holding an
// empty second line, its name over 26px of nothing. The unread counts are
// in before the list draws, so a room's lines are known from its first
// frame: no messages, one line; messages, two (the bar, then the message).
describe("RoomRow's height", () => {
  const draw = (
    lastMessageAt: string | null,
    latest?: ChatLatestMessage | null,
  ) =>
    render(
      <TooltipProvider delayDuration={0}>
        <RoomRow
          room={room}
          latest={latest}
          lastMessageAt={lastMessageAt}
          now={FIXTURE_NOW}
          onOpen={() => {}}
        />
      </TooltipProvider>,
    );

  it("is one line for a room nobody's written in, loading or loaded", () => {
    for (const latest of [undefined, null]) {
      const { unmount } = draw(null, latest);
      expect(document.querySelector("[data-latest-none]")).toBeNull();
      expect(document.querySelector("[data-latest-loading]")).toBeNull();
      unmount();
    }
  });

  it("is one line for a room with messages whose newest came back as nothing", () => {
    // Review round 18: it kept a blank second line, a 54px row.
    draw(FIXTURE_NOW, null);
    expect(document.querySelector("[data-room-row]")?.textContent).not.toMatch(
      /\u00a0/,
    );
    expect(document.querySelector("[data-latest-loading]")).toBeNull();
  });
});

// Review round 19: CMSC351's "Everyone" said "Dec 5" over "No messages
// yet", the unread counts' time for a room whose messages weren't there,
// and Section 0101's time changed as its newest came in at 4.8s. A row's
// time is its newest message's: none while that's on its way, none for a
// room without one.
describe("RoomRow's time", () => {
  const draw = (latest: ChatLatestMessage | null | undefined) =>
    render(
      <TooltipProvider delayDuration={0}>
        <RoomRow
          room={room}
          latest={latest}
          // The room index's time: a day before the newest message's.
          lastMessageAt="2026-12-05T15:00:00.000Z"
          now="2026-12-15T15:00:00.000Z"
          onOpen={() => {}}
        />
      </TooltipProvider>,
    );

  it("is none for a room whose newest message came back as nothing", () => {
    draw(null);
    expect(document.querySelector("time")).toBeNull();
  });

  it("is none while its newest message is on its way", () => {
    draw(undefined);
    expect(document.querySelector("time")).toBeNull();
  });

  it("is its newest message's, not the unread counts'", () => {
    draw({
      id: "msg_fixture_01",
      room: room.id,
      author: aChatAuthor(),
      text: "anyone get 3b?",
      deleted: false,
      createdAt: "2026-12-06T15:00:00.000Z",
    });
    expect(document.querySelector("time")).toHaveAttribute(
      "dateTime",
      "2026-12-06T15:00:00.000Z",
    );
  });
});
