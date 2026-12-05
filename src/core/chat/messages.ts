import {
  type ChatMessageId,
  type Moderation,
  type ModerationDecision,
  type ModerationReason,
  parseRoomId,
  type RoomId,
} from "../schema";

// Message ids, and what a moderation decision means for a chat message
// (V2.md §8.4, docs/MODERATION.md).

/**
 * Sends (and edits) per person per course (V2.md §8.4): a burst limit and a
 * daily one. Past either, the object answers `slow-down` with how long to
 * wait.
 */
export const CHAT_SEND_LIMITS = [
  { count: 10, seconds: 30 },
  { count: 500, seconds: 86_400 },
] as const;

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/**
 * A ULID: 10 characters of milliseconds, then 16 of randomness (the first
 * 10 bytes of `random`), in Crockford base 32. Ids sort by time, so they
 * read well in logs; order within a room is its `seq`.
 */
export function chatMessageId(now: number, random: Uint8Array): ChatMessageId {
  let time = "";
  for (let t = Math.floor(now), i = 0; i < 10; i++, t = Math.floor(t / 32))
    time = (CROCKFORD[t % 32] ?? "0") + time;
  let bits = 0;
  let value = 0;
  let rest = "";
  for (const byte of random.subarray(0, 10)) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      rest += CROCKFORD[(value >> bits) & 31] ?? "0";
    }
  }
  return time + rest.padEnd(16, "0");
}

/**
 * What a decision from `moderate()` (or a later one, through the handler)
 * makes a message. Nobody reviews chat by hand (the owner, 2026-12-05), so:
 * - `publish`: visible to the room;
 * - `hold` or `remove` from the rules or the models: filtered. It isn't
 *   posted, and only its author sees it, with one plain line; they can edit
 *   or delete it;
 * - `remove` from the owner's own tools (`admin`): removed;
 * - `hold` from the owner's Undo: filtered again, as it was before.
 *
 * The spam guard and reports set their own reasons (`repeat`, `flood`,
 * `reported`) in the object, not through here.
 */
export function chatModeration(
  decision: ModerationDecision,
  reasons: readonly ModerationReason[],
): Moderation {
  if (decision === "publish") return { state: "visible" };
  if (decision === "remove" && reasons.some((r) => r.code === "admin"))
    return { state: "removed" };
  return { state: "held", reason: "flagged" };
}

/**
 * What moderation and reports call a message: `<termId>:<courseCode>:<id>`
 * (the course comes from its room). Null for a room id that isn't one.
 */
export function chatMessageRef(room: RoomId, id: ChatMessageId): string | null {
  const parsed = parseRoomId(room);
  return parsed ? `${parsed.termId}:${parsed.courseCode}:${id}` : null;
}
