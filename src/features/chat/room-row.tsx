import { cn } from "cn";
import { BellOff } from "lucide-react";
import type { ComponentProps } from "react";
import {
  DELETED_MESSAGE_WORDS,
  listTimeWords,
  type Room,
  unreadWords,
} from "~/core/chat";
import type { ChatLatestMessage } from "~/core/schema";
import { ListRow, ROW_COVER } from "~/ui/list-row";
import { RADIUS } from "~/ui/radius";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";

// A room in the chat list, on the kit's row: its name ("Everyone",
// "Nelson's Sections", "Section 0101"), and once it has messages its newest
// one under it (or what you've typed there and not sent). When that came is at
// the right of the name, and how many you haven't read (or, muted, the muted
// bell) at the right of the message, so the times line up down the list and a
// message runs to them. Only your rooms are ever listed.

/** How many you haven't read, in Chat's blue. */
export function UnreadMark({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span
      data-unread-mark=""
      // No taller than the line beside it, so a row is one height read or
      // unread.
      className={cn(
        "tnum block min-w-4 bg-product-chat px-1 text-center font-semibold text-2xs text-product-chat-fg leading-4",
        RADIUS.dot,
      )}
    >
      <span aria-hidden="true">{count > 99 ? "99+" : count}</span>
      <span className="sr-only">{unreadWords(count)}</span>
    </span>
  );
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
      // The bar in the line's own height, so the row keeps its size.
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

/** "Draft: does anyone have…": what you've typed in a room and not sent. */
function DraftLine({ text }: { text: string }) {
  return (
    <span className="block truncate" data-private="">
      <span className="font-medium text-fg">Draft:</span> {text}
    </span>
  );
}

/**
 * The place of the dot in a class's heading (./room-list), kept empty before
 * a room: with the row's gap after it, a room's words start under the
 * course's code.
 */
export function RoomLead() {
  return <span aria-hidden="true" className="block w-2 shrink-0" />;
}

/**
 * A room as the kit's `ListRow`. The open room wears the kit's one selected
 * look.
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
  draft = "",
  onOpen,
  onIntent,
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
  /** What you've typed there and not sent; it shows in the newest message's place. */
  draft?: string;
  onOpen: () => void;
  /** The pointer is on it, or a finger just landed: it's likely next. */
  onIntent?: () => void;
}) {
  const showUnread = unread > 0 && !muted;
  // From the newest message alone: the unread counts' time is the room
  // index's, which can outlive the messages.
  const at = latest?.createdAt ?? null;
  const line = draft ? (
    <DraftLine text={draft} />
  ) : latest || (latest === undefined && lastMessageAt !== null) ? (
    <LatestLine latest={latest ?? undefined} you={you} />
  ) : null;
  const mark = muted ? (
    <BellOff
      size={14}
      aria-label="Muted"
      data-muted-mark=""
      className="text-faint"
    />
  ) : (
    <UnreadMark count={unread} />
  );
  return (
    <ListRow
      // A context menu's trigger props and ref (./room-menu).
      {...rest}
      state={current ? "current" : undefined}
      data-room-row={room.id}
      // The name and its time share the first line.
      align="start"
      lead={<RoomLead />}
      // One line for a room with no messages. The list waits for the newest
      // ones before it draws (./room-list), so a row never loses its second.
      secondary={
        line ? (
          <span className="flex items-center gap-3">
            <span className="min-w-0 flex-1">{line}</span>
            {/* No taller than the line, so reading a room never changes its
                row's height. */}
            {mark}
          </span>
        ) : undefined
      }
      className={cn(
        "relative max-md:min-h-11",
        !current && "hover:bg-hover menu-open:bg-hover-weak",
      )}
    >
      <span className="flex items-center gap-3">
        {/* Whose sections, and which: the only room its name and heading
            don't say in full. */}
        <WithTooltip
          label={room.description}
          side="right"
          disabled={room.kind !== "professor"}
        >
          <button
            type="button"
            aria-current={current ? "page" : undefined}
            onClick={onOpen}
            onPointerEnter={onIntent}
            className={cn(
              ROW_COVER,
              "block min-w-0 flex-1 truncate text-left",
              showUnread && "emph-label",
            )}
          >
            {room.name}
          </button>
        </WithTooltip>
        {at ? (
          <time
            dateTime={at}
            className={cn(
              "tnum shrink-0 font-normal text-xs leading-5",
              showUnread ? "text-fg" : "text-faint",
            )}
          >
            {listTimeWords(at, now)}
          </time>
        ) : null}
        {line ? null : mark}
      </span>
    </ListRow>
  );
}
