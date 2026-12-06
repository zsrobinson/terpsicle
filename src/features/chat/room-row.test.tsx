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
  });
});
