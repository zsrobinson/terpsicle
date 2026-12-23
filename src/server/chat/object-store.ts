// The CourseChat object's own SQLite (V2.md §8.4): rooms that have had a
// message, messages, reactions, the send log behind the rate limits, and
// who reported what (each report hides a message for its reporter).
// Nothing here exists until a room's first message: a course's chat that
// nobody wrote in costs no storage (V2.md §8.3), so reads before then
// answer as if every table were empty and the schema is made on first write.
import { z } from "zod";
import {
  canAddReaction,
  HeldReasonSchema,
  LEGACY_REACTIONS,
  type Reaction,
  ReactionSchema,
  type Reactions,
  type RoomId,
} from "~/core/schema";

/**
 * Reports, as the object needs them: each hides its message for whoever
 * reported it, and enough different people hide it from the room
 * (`chatReportsHide`). D1's `reports` keeps the reason; this keeps who, so
 * a reader's pages and the room's frames can leave it out. Account deletion
 * clears a person's rows here (`purgeAuthor`).
 */
const HIDES = `
CREATE TABLE IF NOT EXISTS hides (
  message_id  TEXT NOT NULL,
  user_id     TEXT NOT NULL,
  at          TEXT NOT NULL,
  PRIMARY KEY (message_id, user_id)
);
CREATE INDEX IF NOT EXISTS hides_by_user ON hides (user_id);
`;

// `messages_by_thread` is named for the threads Chat once had: objects already
// have it, and it finds a message's replies.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS rooms (
  room_id     TEXT PRIMARY KEY,
  last_seq    INTEGER NOT NULL,
  created_at  TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
  id           TEXT PRIMARY KEY,
  room_id      TEXT NOT NULL,
  seq          INTEGER NOT NULL,
  author_id    TEXT NOT NULL,
  author_name  TEXT NOT NULL,
  body         TEXT NOT NULL,
  reply_to     TEXT,
  status       TEXT NOT NULL CHECK (status IN ('checking', 'visible', 'held', 'removed')),
  held_reason  TEXT,
  client_req   TEXT NOT NULL,
  created_at   TEXT NOT NULL,
  edited_at    TEXT,
  check_after  INTEGER,
  deleted_at   TEXT,
  shown        INTEGER NOT NULL DEFAULT 0,
  UNIQUE (author_id, client_req),
  UNIQUE (room_id, seq)
);
CREATE INDEX IF NOT EXISTS messages_by_thread ON messages (reply_to, seq);
CREATE INDEX IF NOT EXISTS messages_checking ON messages (check_after) WHERE check_after IS NOT NULL;
CREATE TABLE IF NOT EXISTS reactions (
  message_id  TEXT NOT NULL,
  reaction    TEXT NOT NULL,
  user_id     TEXT NOT NULL,
  at          TEXT NOT NULL,
  PRIMARY KEY (message_id, reaction, user_id)
);
CREATE TABLE IF NOT EXISTS sends (author_id TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS sends_by_author ON sends (author_id, at);
${HIDES}`;

export const MessageStatusSchema = z.enum([
  "checking",
  "visible",
  "held",
  "removed",
]);
export type MessageStatus = z.infer<typeof MessageStatusSchema>;

export const MessageRowSchema = z.object({
  id: z.string(),
  room_id: z.string(),
  seq: z.number().int(),
  author_id: z.string(),
  /** The author's name when they wrote it, shown if their account is gone. */
  author_name: z.string(),
  body: z.string(),
  reply_to: z.string().nullable(),
  status: MessageStatusSchema,
  held_reason: HeldReasonSchema.nullable(),
  client_req: z.string(),
  created_at: z.string(),
  edited_at: z.string().nullable(),
  /** Epoch ms after which a message still `checking` is screened again; null while the moderation cron owns it. */
  check_after: z.number().int().nullable(),
  /**
   * When its author deleted it: a shown message stays as a tombstone ("Message
   * deleted by author"), with its text gone. Absent in rows from before the
   * column (none were deleted that way).
   */
  deleted_at: z.string().nullable().default(null),
  /** 1 once the room has been sent it, whatever has happened to it since. */
  shown: z.number().int(),
});
export type MessageRow = z.infer<typeof MessageRowSchema>;

export type MetaKey =
  | "term_id"
  | "course_code"
  | "read_only_at"
  | "delete_at"
  | "read_only_announced";

const toRow = (r: unknown) => MessageRowSchema.parse(r);

export class ObjectStore {
  #ready: boolean;

  constructor(private readonly storage: DurableObjectStorage) {
    this.#ready =
      storage.sql
        .exec(
          "SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'messages'",
        )
        .one().n === 1;
    if (this.#ready) this.#migrate();
  }

  /** Columns added after an object's tables were made. */
  #migrate(): void {
    const columns = this.sql
      .exec("SELECT name FROM pragma_table_info('messages')")
      .toArray()
      .map((r) => String(r.name));
    if (!columns.includes("deleted_at"))
      this.sql.exec("ALTER TABLE messages ADD COLUMN deleted_at TEXT");
    if (!columns.includes("shown"))
      this.sql.exec(
        `ALTER TABLE messages ADD COLUMN shown INTEGER NOT NULL DEFAULT 0;
         UPDATE messages SET shown = 1
         WHERE status = 'visible' OR held_reason = 'reported' OR edited_at IS NOT NULL`,
      );
    // Objects made before reports hid messages per reader.
    this.sql.exec(HIDES);
    // Reactions stored as one of the old five words take their emoji. Where someone had both, the emoji row stays.
    for (const [word, emoji] of Object.entries(LEGACY_REACTIONS))
      this.sql.exec(
        "UPDATE OR IGNORE reactions SET reaction = ? WHERE reaction = ?",
        emoji,
        word,
      );
    this.sql.exec(
      "DELETE FROM reactions WHERE reaction IN (SELECT value FROM json_each(?))",
      JSON.stringify(Object.keys(LEGACY_REACTIONS)),
    );
  }

  private get sql(): SqlStorage {
    return this.storage.sql;
  }

  /** Whether anything was ever written. */
  get exists(): boolean {
    return this.#ready;
  }

  /** Makes the tables: only on a write. */
  ensure(): void {
    if (this.#ready) return;
    this.sql.exec(SCHEMA);
    this.#ready = true;
  }

  /** After `deleteAll()`: back to no storage. */
  forget(): void {
    this.#ready = false;
  }

  meta(key: MetaKey): string | null {
    if (!this.#ready) return null;
    const row = this.sql
      .exec("SELECT value FROM meta WHERE key = ?", key)
      .toArray()[0];
    return row ? String(row.value) : null;
  }

  setMeta(key: MetaKey, value: string): void {
    this.ensure();
    this.sql.exec(
      "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
      key,
      value,
    );
  }

  message(id: string): MessageRow | null {
    if (!this.#ready) return null;
    const row = this.sql
      .exec("SELECT * FROM messages WHERE id = ?", id)
      .toArray()[0];
    return row ? toRow(row) : null;
  }

  /** Several messages by id, for the quotes over replies; missing ones are left out. */
  messages(ids: readonly string[]): Map<string, MessageRow> {
    const out = new Map<string, MessageRow>();
    if (!this.#ready || ids.length === 0) return out;
    const rows = this.sql
      .exec(
        "SELECT * FROM messages WHERE id IN (SELECT value FROM json_each(?))",
        JSON.stringify([...new Set(ids)]),
      )
      .toArray();
    for (const r of rows) {
      const row = toRow(r);
      out.set(row.id, row);
    }
    return out;
  }

  /** The author's message sent with this request id, if any (idempotent sends). */
  messageByRequest(authorId: string, req: string): MessageRow | null {
    if (!this.#ready) return null;
    const row = this.sql
      .exec(
        "SELECT * FROM messages WHERE author_id = ? AND client_req = ?",
        authorId,
        req,
      )
      .toArray()[0];
    return row ? toRow(row) : null;
  }

  hasRoom(room: RoomId): boolean {
    if (!this.#ready) return false;
    return (
      this.sql
        .exec("SELECT COUNT(*) AS n FROM rooms WHERE room_id = ?", room)
        .one().n === 1
    );
  }

  /** The room's newest seq given out (shown or not), or null with no messages yet. */
  lastSeq(room: RoomId): number | null {
    if (!this.#ready) return null;
    const row = this.sql
      .exec("SELECT last_seq FROM rooms WHERE room_id = ?", room)
      .toArray()[0];
    return row ? Number(row.last_seq) : null;
  }

  /** Stores a new message at the room's next seq; the room's row comes with its first. */
  insertMessage(
    m: Omit<MessageRow, "seq" | "deleted_at" | "shown">,
  ): MessageRow {
    this.ensure();
    return this.storage.transactionSync(() => {
      const seq =
        Number(
          this.sql
            .exec(
              "SELECT COALESCE(MAX(last_seq), 0) AS n FROM rooms WHERE room_id = ?",
              m.room_id,
            )
            .one().n,
        ) + 1;
      this.sql.exec(
        `INSERT INTO rooms (room_id, last_seq, created_at) VALUES (?, ?, ?)
         ON CONFLICT (room_id) DO UPDATE SET last_seq = excluded.last_seq`,
        m.room_id,
        seq,
        m.created_at,
      );
      this.sql.exec(
        `INSERT INTO messages (id, room_id, seq, author_id, author_name, body, reply_to,
           status, held_reason, client_req, created_at, edited_at, check_after)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        m.id,
        m.room_id,
        seq,
        m.author_id,
        m.author_name,
        m.body,
        m.reply_to,
        m.status,
        m.held_reason,
        m.client_req,
        m.created_at,
        m.edited_at,
        m.check_after,
      );
      return { ...m, seq, deleted_at: null, shown: 0 };
    });
  }

  /**
   * Posts a message now, after everything said since it was written: at its
   * old place, whoever has read the room past it would never see it. One
   * nothing followed stays as it is.
   */
  postLast(row: MessageRow, at: string): MessageRow {
    return this.storage.transactionSync(() => {
      const last = this.lastSeq(row.room_id) ?? row.seq;
      if (last === row.seq) return row;
      const seq = last + 1;
      this.sql.exec(
        "UPDATE rooms SET last_seq = ? WHERE room_id = ?",
        seq,
        row.room_id,
      );
      this.sql.exec(
        "UPDATE messages SET seq = ?, created_at = ? WHERE id = ?",
        seq,
        at,
        row.id,
      );
      return { ...row, seq, created_at: at };
    });
  }

  /** A new text from its author, to be screened again. */
  editMessage(id: string, body: string, at: string, checkAfter: number): void {
    this.sql.exec(
      `UPDATE messages SET body = ?, edited_at = ?, status = 'checking',
         held_reason = NULL, check_after = ? WHERE id = ?`,
      body,
      at,
      checkAfter,
      id,
    );
  }

  setModeration(
    id: string,
    status: MessageStatus,
    heldReason: MessageRow["held_reason"],
    checkAfter: number | null,
  ): void {
    this.sql.exec(
      "UPDATE messages SET status = ?, held_reason = ?, check_after = ? WHERE id = ?",
      status,
      heldReason,
      checkAfter,
      id,
    );
  }

  /** The room has been sent it: it's never new to them again. */
  markShown(id: string): void {
    this.sql.exec("UPDATE messages SET shown = 1 WHERE id = ?", id);
  }

  /** Pushes a message's next recheck back, so a failing check isn't retried in a tight loop. */
  setCheckAfter(id: string, at: number): void {
    this.sql.exec("UPDATE messages SET check_after = ? WHERE id = ?", at, id);
  }

  deleteMessage(id: string): void {
    this.storage.transactionSync(() => {
      this.sql.exec("DELETE FROM reactions WHERE message_id = ?", id);
      this.sql.exec("DELETE FROM hides WHERE message_id = ?", id);
      this.sql.exec("DELETE FROM messages WHERE id = ?", id);
    });
  }

  /**
   * Its author deleted a message the room had seen: the text and reactions
   * go, and a tombstone keeps its place, author and time, so the room's
   * record still says something was there.
   */
  tombstone(id: string, at: string): void {
    this.storage.transactionSync(() => {
      this.sql.exec("DELETE FROM reactions WHERE message_id = ?", id);
      this.sql.exec(
        "UPDATE messages SET body = '', deleted_at = ?, check_after = NULL WHERE id = ?",
        at,
        id,
      );
    });
  }

  /**
   * The newest message everyone in `room` can see (a tombstone included),
   * less any `viewer` reported, or null.
   */
  latestVisible(room: RoomId, viewer: string): MessageRow | null {
    if (!this.#ready) return null;
    const row = this.sql
      .exec(
        `SELECT * FROM messages WHERE room_id = ?1 AND status = 'visible'
           AND NOT EXISTS (SELECT 1 FROM hides h WHERE h.message_id = messages.id AND h.user_id = ?2)
         ORDER BY seq DESC LIMIT 1`,
        room,
        viewer,
      )
      .toArray()[0];
    return row ? toRow(row) : null;
  }

  /**
   * A page of a room, oldest first, replies included. Visible ones, plus
   * the viewer's own that are still checking or held, less any the viewer
   * reported. `more`: older ones remain.
   */
  page(
    room: RoomId,
    opts: {
      beforeSeq: number | null;
      limit: number;
      viewer: string;
    },
  ): { rows: MessageRow[]; more: boolean } {
    if (!this.#ready) return { rows: [], more: false };
    const rows = this.sql
      .exec(
        `SELECT * FROM messages
         WHERE room_id = ?1
           AND (?2 IS NULL OR seq < ?2)
           AND (status = 'visible' OR (author_id = ?3 AND status IN ('checking', 'held')))
           AND NOT EXISTS (SELECT 1 FROM hides h WHERE h.message_id = messages.id AND h.user_id = ?3)
         ORDER BY seq DESC LIMIT ?4`,
        room,
        opts.beforeSeq,
        opts.viewer,
        opts.limit + 1,
      )
      .toArray()
      .map(toRow);
    return {
      rows: rows.slice(0, opts.limit).reverse(),
      more: rows.length > opts.limit,
    };
  }

  /** Who reacted to each message, in the order they did. */
  reactionsFor(ids: readonly string[]): Map<string, Reactions> {
    const out = new Map<string, Reactions>();
    if (!this.#ready || ids.length === 0) return out;
    const rows = this.sql
      .exec(
        `SELECT message_id, reaction, user_id FROM reactions
         WHERE message_id IN (SELECT value FROM json_each(?))
         ORDER BY at, rowid`,
        JSON.stringify(ids),
      )
      .toArray();
    for (const r of rows) {
      const id = String(r.message_id);
      const reaction = ReactionSchema.safeParse(r.reaction);
      if (!reaction.success) continue;
      const reactions = out.get(id) ?? {};
      reactions[reaction.data] = [
        ...(reactions[reaction.data] ?? []),
        String(r.user_id),
      ];
      out.set(id, reactions);
    }
    return out;
  }

  /**
   * Adds or takes back one person's reaction. False, and nothing changes,
   * when adding a new one to a message that has all it can hold.
   */
  setReaction(
    id: string,
    reaction: Reaction,
    userId: string,
    on: boolean,
    at: string,
  ): boolean {
    if (on) {
      const held = this.reactionsFor([id]).get(id) ?? {};
      if (!canAddReaction(held, reaction)) return false;
      this.sql.exec(
        "INSERT INTO reactions (message_id, reaction, user_id, at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING",
        id,
        reaction,
        userId,
        at,
      );
    } else
      this.sql.exec(
        "DELETE FROM reactions WHERE message_id = ? AND reaction = ? AND user_id = ?",
        id,
        reaction,
        userId,
      );
    return true;
  }

  /**
   * Visible messages by others after each read marker (seq), per room; one
   * its author deleted has nothing to read. Rooms without messages are left
   * out.
   */
  unread(
    rooms: readonly RoomId[],
    markers: ReadonlyMap<RoomId, number>,
    viewer: string,
  ): Map<RoomId, number> {
    const out = new Map<RoomId, number>();
    if (!this.#ready || rooms.length === 0) return out;
    const marks = rooms.map((room) => ({ room, seq: markers.get(room) ?? 0 }));
    const rows = this.sql
      .exec(
        `SELECT m.room_id, COUNT(*) AS n FROM messages m
         JOIN json_each(?1) AS j ON json_extract(j.value, '$.room') = m.room_id
         WHERE m.status = 'visible' AND m.deleted_at IS NULL
           AND m.author_id <> ?2
           AND m.seq > json_extract(j.value, '$.seq')
           AND NOT EXISTS (SELECT 1 FROM hides h WHERE h.message_id = m.id AND h.user_id = ?2)
         GROUP BY m.room_id`,
        JSON.stringify(marks),
        viewer,
      )
      .toArray();
    for (const r of rows) out.set(String(r.room_id), Number(r.n));
    return out;
  }

  /**
   * Hides a message for someone who reported it. Returns how many different
   * people have now: the same person twice counts once.
   */
  hide(messageId: string, userId: string, at: string): number {
    this.ensure();
    this.sql.exec(
      "INSERT INTO hides (message_id, user_id, at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
      messageId,
      userId,
      at,
    );
    return this.hiders(messageId).size;
  }

  /**
   * Takes a reporter's hide back (Undo): how many people still hide it, or
   * null when this person had no hide on it.
   */
  unhide(messageId: string, userId: string): number | null {
    if (!this.#ready) return null;
    const gone = this.sql.exec(
      "DELETE FROM hides WHERE message_id = ? AND user_id = ?",
      messageId,
      userId,
    ).rowsWritten;
    return gone > 0 ? this.hiders(messageId).size : null;
  }

  /** Everyone who reported this message, so the room's frames can skip them. */
  hiders(messageId: string): Set<string> {
    if (!this.#ready) return new Set();
    return new Set(
      this.sql
        .exec("SELECT user_id FROM hides WHERE message_id = ?", messageId)
        .toArray()
        .map((r) => String(r.user_id)),
    );
  }

  /** How many sends the author made since `since` (epoch ms), and when the first was. */
  sendsSince(
    authorId: string,
    since: number,
  ): { count: number; first: number | null } {
    if (!this.#ready) return { count: 0, first: null };
    const row = this.sql
      .exec(
        "SELECT COUNT(*) AS n, MIN(at) AS first FROM sends WHERE author_id = ? AND at > ?",
        authorId,
        since,
      )
      .one();
    return {
      count: Number(row.n),
      first: row.first === null ? null : Number(row.first),
    };
  }

  /** Logs a send, and forgets ones older than `keepAfter`. */
  logSend(authorId: string, at: number, keepAfter: number): void {
    this.ensure();
    this.sql.exec(
      "INSERT INTO sends (author_id, at) VALUES (?, ?)",
      authorId,
      at,
    );
    this.sql.exec("DELETE FROM sends WHERE at <= ?", keepAfter);
  }

  /**
   * Account deletion (V2.md §4.7): the author's messages with every
   * reaction and report on them, their reactions and reports on other
   * messages, and their send log. Returns the messages that went. Running it
   * again finds nothing.
   */
  purgeAuthor(authorId: string): MessageRow[] {
    if (!this.#ready) return [];
    return this.storage.transactionSync(() => {
      const rows = this.sql
        .exec("SELECT * FROM messages WHERE author_id = ?", authorId)
        .toArray()
        .map(toRow);
      this.sql.exec(
        `DELETE FROM reactions WHERE user_id = ?1
           OR message_id IN (SELECT id FROM messages WHERE author_id = ?1)`,
        authorId,
      );
      this.sql.exec(
        `DELETE FROM hides WHERE user_id = ?1
           OR message_id IN (SELECT id FROM messages WHERE author_id = ?1)`,
        authorId,
      );
      this.sql.exec("DELETE FROM messages WHERE author_id = ?", authorId);
      this.sql.exec("DELETE FROM sends WHERE author_id = ?", authorId);
      return rows;
    });
  }

  /**
   * The author's own messages, oldest first, for their data file. Ones
   * they deleted are left out: their text is gone already.
   */
  authorMessages(authorId: string): MessageRow[] {
    if (!this.#ready) return [];
    return this.sql
      .exec(
        "SELECT * FROM messages WHERE author_id = ? AND deleted_at IS NULL ORDER BY seq",
        authorId,
      )
      .toArray()
      .map(toRow);
  }

  /** Messages still checking whose recheck time has come. */
  dueForCheck(now: number, limit: number): MessageRow[] {
    if (!this.#ready) return [];
    return this.sql
      .exec(
        `SELECT * FROM messages WHERE status = 'checking' AND check_after IS NOT NULL
           AND check_after <= ? ORDER BY check_after LIMIT ?`,
        now,
        limit,
      )
      .toArray()
      .map(toRow);
  }

  /** The earliest recheck time, if any message is waiting for one. */
  nextCheck(): number | null {
    if (!this.#ready) return null;
    const row = this.sql
      .exec(
        "SELECT MIN(check_after) AS at FROM messages WHERE check_after IS NOT NULL",
      )
      .one();
    return row.at === null ? null : Number(row.at);
  }
}
