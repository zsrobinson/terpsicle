import { cn } from "cn";
import { BellOff, CalendarClock, Hash, Users } from "lucide-react";
import type { ComponentProps } from "react";
import {
  DELETED_MESSAGE_WORDS,
  listTimeWords,
  type Room,
  unreadWords,
} from "~/core/chat";
import type { ChatLatestMessage } from "~/core/schema";
import { ListRow } from "~/ui/list-row";
import { RADIUS } from "~/ui/radius";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";

// A room in the chat list, on the kit's row (the owner, 2026-09-29): its
// name ("Everyone", "Nelson's Sections", "Section 0101") with its newest
// message under it, when that message came, and an unread mark in Chat's
// blue (a dot for one, the count for more). A muted room shows its muted
// bell at the row's right edge instead. Only your rooms are ever listed.

/** A row's one control, answering for the whole row (which is `relative`). */
export const ROW_LINK = "after:absolute after:inset-0";

/** Unread, in Chat's blue: a dot for one message, the count for more. */
export function UnreadMark({ count }: { count: number }) {
  if (count <= 0) return null;
  if (count === 1)
    return (
      <span
        data-unread-mark="dot"
        className={cn("block size-2.5 bg-product-chat", RADIUS.dot)}
      >
        <span className="sr-only">{unreadWords(count)}</span>
      </span>
    );
  return (
    <span
      data-unread-mark="count"
      // No taller than the line beside it, so a row keeps its height read or
      // unread and the list never jumps.
      className={cn(
        "tnum block min-w-4 bg-product-chat px-1 text-center font-semibold text-2xs text-product-chat-fg leading-4",
        RADIUS.control,
      )}
    >
      <span aria-hidden="true">{count > 99 ? "99+" : count}</span>
      <span className="sr-only">{unreadWords(count)}</span>
    </span>
  );
}

/** Every kind of room has its icon: # everyone, people, a section's meetings. */
function RoomIcon({ room }: { room: Room }) {
  if (room.kind === "course")
    return <Hash size={14} aria-hidden="true" className="text-muted" />;
  if (room.kind === "professor")
    return <Users size={14} aria-hidden="true" className="text-muted" />;
  return <CalendarClock size={14} aria-hidden="true" className="text-muted" />;
}

/**
 * "Alex: anyone get 3b?", "You: on it", "Alex: Message deleted by author".
 * A room with messages whose newest hasn't arrived yet shows a bar in its
 * place. A room nobody's written in, or whose newest came back as nothing,
 * has no second line at all: a list of "No messages yet" is noise, and a
 * bar that never fills reads as broken.
 */
function LatestLine({
  latest,
  you,
}: {
  latest: ChatLatestMessage | undefined;
  you: string | null;
}) {
  if (!latest)
    return (
      // The bar in a line box of the text's own height, so the row is the
      // height it'll be with the message in (review round 16).
      <span className="flex h-lh items-center">
        <Skeleton data-latest-loading="" className="h-2.5 w-40 max-w-full" />
      </span>
    );
  const who =
    latest.author.directoryId === you
      ? "You"
      : (latest.author.name.split(/\s+/)[0] ?? latest.author.name);
  return (
    <span className="block truncate" data-private="">
      {who}:{" "}
      {latest.deleted ? (
        <span className="italic">{DELETED_MESSAGE_WORDS}</span>
      ) : (
        latest.text
      )}
    </span>
  );
}

/**
 * A room as the kit's `ListRow`: its icon, its name with its newest message
 * under it, and at the right when that was and its unread mark (or, muted,
 * the muted bell). The open room wears the kit's one selected look.
 */
export function RoomRow({
  room,
  latest,
  lastMessageAt = null,
  you = null,
  now,
  unread = 0,
  muted = false,
  current = false,
  onOpen,
  ...rest
}: Omit<ComponentProps<"div">, "children"> & {
  room: Room;
  /**
   * Its newest message: undefined while it's on its way, null when it came
   * back as nothing (the room's messages are gone).
   */
  latest?: ChatLatestMessage | null;
  /**
   * When its newest message was sent, from the unread counts; null before
   * the first. Only says whether it has messages (a second line): the time
   * shown is its newest message's own.
   */
  lastMessageAt?: string | null;
  /** Your directory id: your own message reads "You: …". */
  you?: string | null;
  now: string;
  unread?: number;
  muted?: boolean;
  current?: boolean;
  onOpen: () => void;
}) {
  const bold = unread > 0 && !muted;
  // When its newest message was sent, from that message alone: none until
  // it's in, and none for a room that has none. The unread counts' time is
  // the room index's, which can outlive the messages (a preview's rooms
  // start empty over a shared database): "Dec 5" stood over "No messages
  // yet", and on a room whose newest came at 4.8s it read one day, then
  // another, 16px narrower (review round 19). Appearing moves nothing: the
  // unread mark keeps the line's right end, and the name is cut, not
  // wrapped.
  const at = latest?.createdAt ?? null;
  return (
    <ListRow
      // A context menu's trigger props and ref (./room-menu).
      {...rest}
      state={current ? "current" : undefined}
      data-room-row={room.id}
      // The name, its time and the icon share the first line's top, read or
      // unread.
      align="start"
      lead={
        <span className="flex h-5 w-4 items-center justify-center">
          <RoomIcon room={room} />
        </span>
      }
      secondary={
        latest || (latest === undefined && lastMessageAt !== null) ? (
          <LatestLine latest={latest ?? undefined} you={you} />
        ) : // Nobody's written in it, or its newest came back as nothing (a
        // preview's rooms start empty over a shared database): one line,
        // 36px, never a second line of nothing (review round 18: 54px rows
        // over an empty line). The list waits for the newest messages
        // before it draws (./room-list), so a row never loses its line.
        undefined
      }
      trail={
        // The mark on the time's line, never under it: stacked, an unread
        // row with no second line was 14px taller, and reading it moved
        // every row below (review round 15; docs/RULES.md, R-C).
        <span className="flex h-5 items-center gap-1.5">
          {at ? (
            <time
              dateTime={at}
              className={cn(
                "tnum text-xs leading-5",
                bold ? "text-fg" : "text-faint",
              )}
            >
              {listTimeWords(at, now)}
            </time>
          ) : null}
          {muted ? (
            <BellOff
              size={14}
              aria-label="Muted"
              data-muted-mark=""
              className="text-faint"
            />
          ) : (
            <UnreadMark count={unread} />
          )}
        </span>
      }
      className={cn(
        "relative max-md:min-h-11",
        !current && "hover:bg-hover menu-open:bg-hover-weak",
      )}
    >
      <WithTooltip label={room.description} side="right">
        <button
          type="button"
          aria-current={current ? "page" : undefined}
          onClick={onOpen}
          className={cn(
            ROW_LINK,
            "block w-full min-w-0 truncate text-left",
            bold && "font-semibold",
          )}
        >
          {room.name}
        </button>
      </WithTooltip>
    </ListRow>
  );
}
