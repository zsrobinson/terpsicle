import {
  Bell,
  BellOff,
  BookOpen,
  CheckCheck,
  Info,
  LogOut,
  SlidersHorizontal,
} from "lucide-react";
import { type ReactElement, useState } from "react";
import { CourseCode as CourseCodeLink } from "~/components/course-code";
import type { Room } from "~/core/chat";
import type { CourseCode } from "~/core/schema";
import {
  ActionContextMenu,
  ActionMenu,
  ActionMenuItem,
  ActionMenuLinkItem,
  ActionMenuSeparator,
} from "~/ui/action-menu";
import { Button } from "~/ui/button";
import { isMuted, useChatHome, useChatUnread, useMainPlan } from "./chat-home";
import { followCourse, muteRoom, unfollowCourse } from "./chat-mutations";
import { showNote, showUndo } from "./undo";

// A room's actions, in two places: the one button in its top bar (the
// owner, 2026-09-29: "we don't need the room info thing, just a button in
// that top bar (with icon and label)"), "Options", a menu (a sheet on a
// phone) with mute or unmute, leave a course you joined, and what's
// allowed; and its row's right-click (or long-press) menu in the list, with
// mark read, mute or unmute, and leave. Who's here shows in the room
// itself, as joins; how many, in the header.

// "Posting here": neutral and matter-of-fact, never a lecture (the owner,
// 2026-09-28: "like you're a cop"), and nothing about a bot reading every
// message (2026-09-27). Your name being on it says the rest.
export const ROOM_RULES = [
  "Your name is on everything you post here, so posting answers to graded work is a bad idea.",
  "Report is in each message's menu (…). It hides the message for you, and nobody sees who reported it.",
] as const;

/** Mute and leave for a room, as both menus offer them. */
function useRoomActions(courseCode: CourseCode, room: Room) {
  const unread = useChatUnread();
  const mutes = useChatHome((s) => s.mutes);
  const muted = isMuted(mutes, unread, room.id);
  const following = useChatHome((s) =>
    s.termId ? (s.follows[s.termId] ?? []).includes(courseCode) : false,
  );
  const plan = useMainPlan();
  const inPlan = plan?.courses.some((c) => c.courseCode === courseCode);
  const [busy, setBusy] = useState(false);

  const mute = async (on: boolean) => {
    setBusy(true);
    const ok = await muteRoom(courseCode, room.id, on);
    setBusy(false);
    if (!ok)
      showNote(
        on ? "We couldn't mute this room." : "We couldn't unmute this room.",
        () => void mute(on),
      );
  };
  const leave = async () => {
    if (!(await unfollowCourse(courseCode)))
      return showNote(`We couldn't leave ${courseCode} chat.`, leave);
    showUndo(`Left ${courseCode} chat`, () => void followCourse(courseCode));
  };
  return {
    muted,
    busy,
    mute,
    /** A course you joined, not one your main plan gives you. */
    leave: following && !inPlan ? leave : null,
    /** The main plan's name, when that's why you're in it. */
    fromPlan: inPlan ? (plan?.name ?? null) : null,
  };
}

export function RoomMenu({
  courseCode,
  room,
  onAllowed,
}: {
  courseCode: CourseCode;
  room: Room;
  /** Opens "What's allowed". */
  onAllowed: () => void;
}) {
  const { muted, busy, mute, leave, fromPlan } = useRoomActions(
    courseCode,
    room,
  );
  // Chat's term, the one in session: the course opens in Schedule there.
  const termId = useChatHome((s) => s.termId);
  return (
    <ActionMenu
      title={room.label}
      // Who's in it, which a desktop's list says in the room's tooltip: a
      // phone's sheet says it under the title.
      description={room.description}
      tooltip="Mute, leave, and what's allowed"
      align="end"
      trigger={
        // Its word beside the icon from `md`; a phone's header gives the
        // room's name that room, so there it's the icon, named.
        <Button
          variant="ghost"
          size="sm"
          disabled={busy}
          aria-label={muted ? "Muted" : "Options"}
          className="max-md:size-11 max-md:px-0"
        >
          {muted ? (
            <BellOff aria-hidden="true" />
          ) : (
            <SlidersHorizontal aria-hidden="true" />
          )}
          <span className="max-md:hidden">{muted ? "Muted" : "Options"}</span>
        </Button>
      }
    >
      <ActionMenuItem
        icon={muted ? <Bell /> : <BellOff />}
        tooltip={
          muted
            ? "Count this room's messages as unread again"
            : "Stop counting this room's messages as unread"
        }
        onSelect={() => void mute(!muted)}
      >
        {muted ? "Unmute this room" : "Mute this room"}
      </ActionMenuItem>
      {fromPlan ? (
        <ActionMenuItem
          icon={<LogOut />}
          disabled
          hint={`It's in ${fromPlan}, your main schedule`}
        >
          Leave {courseCode} chat
        </ActionMenuItem>
      ) : leave ? (
        <ActionMenuItem
          icon={<LogOut />}
          tooltip={`Take ${courseCode} out of your list. You can undo this`}
          onSelect={() => void leave()}
        >
          Leave {courseCode} chat
        </ActionMenuItem>
      ) : null}
      <ActionMenuSeparator />
      <ActionMenuLinkItem
        icon={<BookOpen />}
        tooltip={`${courseCode}'s sections, instructors and grades, in Schedule`}
        render={<CourseCodeLink code={courseCode} termId={termId} />}
      >
        About {courseCode}
      </ActionMenuLinkItem>
      <ActionMenuItem
        icon={<Info />}
        tooltip="Chat's rules, in a few lines"
        onSelect={onAllowed}
      >
        What's allowed
      </ActionMenuItem>
    </ActionMenu>
  );
}

/**
 * A room row's right-click (or long-press) menu in the list: mark it read,
 * mute or unmute it, and leave a course you joined (from its Everyone). The
 * room's own Options has the same Mute and Leave, by the same names in the
 * same order, and opening the room marks it read: nothing is only here
 * (docs/COHESION.md, "Click first, right-click as a shortcut").
 */
export function RoomContextMenu({
  courseCode,
  room,
  unread,
  children,
}: {
  courseCode: CourseCode;
  room: Room;
  unread: number;
  children: ReactElement;
}) {
  const { muted, mute, leave } = useRoomActions(courseCode, room);
  return (
    <ActionContextMenu target={children} title={room.label}>
      {unread > 0 ? (
        <ActionMenuItem
          icon={<CheckCheck aria-hidden="true" />}
          onSelect={() => useChatHome.getState().markRoomRead(room.id)}
        >
          Mark read
        </ActionMenuItem>
      ) : null}
      <ActionMenuItem
        icon={
          muted ? <Bell aria-hidden="true" /> : <BellOff aria-hidden="true" />
        }
        onSelect={() => void mute(!muted)}
      >
        {muted ? "Unmute this room" : "Mute this room"}
      </ActionMenuItem>
      {leave && room.kind === "course" ? (
        <ActionMenuItem
          icon={<LogOut aria-hidden="true" />}
          onSelect={() => void leave()}
        >
          Leave {courseCode} chat
        </ActionMenuItem>
      ) : null}
    </ActionContextMenu>
  );
}
