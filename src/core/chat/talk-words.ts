import type {
  ChatErrorCode,
  ChatMessage,
  ChatReportReason,
  HeldReason,
  Moderation,
} from "../schema";
import { MAX_REACTIONS } from "../schema/reactions";
import { campusDate, stopEndWords } from "../time/format";

// Plain words for a conversation (SPEC §3.13, with contractions): times and
// day dividers in College Park time, what your held messages say, who's
// typing, and the report reasons. Never red, never alarming (DESIGN §5).

const ZONE = "America/New_York";

const WEEKDAY = new Intl.DateTimeFormat("en-US", {
  timeZone: ZONE,
  weekday: "long",
  month: "short",
  day: "numeric",
});
const WITH_YEAR = new Intl.DateTimeFormat("en-US", {
  timeZone: ZONE,
  month: "short",
  day: "numeric",
  year: "numeric",
});
const CLOCK = new Intl.DateTimeFormat("en-US", {
  timeZone: ZONE,
  hour: "numeric",
  minute: "2-digit",
});

/** "2026-09-25": the College Park date of an instant. */
export function campusDay(iso: string): string {
  return campusDate(iso);
}

/** Whole days from one campus date to another. */
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

/** A day divider: "Today", "Yesterday", "Wednesday, Sep 23", or "Sep 23, 2025" past a week. */
export function dayWords(iso: string, now: string): string {
  const ago = daysBetween(campusDay(iso), campusDay(now));
  if (ago <= 0) return "Today";
  if (ago === 1) return "Yesterday";
  if (ago < 7) return WEEKDAY.format(new Date(iso));
  return WITH_YEAR.format(new Date(iso));
}

/** "2:14pm", "11:05am". */
export function clockWords(iso: string): string {
  return CLOCK.format(new Date(iso)).replace(" ", "").toLowerCase();
}

const SHORT_WEEKDAY = new Intl.DateTimeFormat("en-US", {
  timeZone: ZONE,
  weekday: "short",
});
const SHORT_DATE = new Intl.DateTimeFormat("en-US", {
  timeZone: ZONE,
  month: "short",
  day: "numeric",
});

/** A list row's time: "2:14pm" today, "Yesterday", "Wed" this week, else "Sep 23". */
export function listTimeWords(iso: string, now: string): string {
  const ago = daysBetween(campusDay(iso), campusDay(now));
  if (ago <= 0) return clockWords(iso);
  if (ago === 1) return "Yesterday";
  if (ago < 7) return SHORT_WEEKDAY.format(new Date(iso));
  return SHORT_DATE.format(new Date(iso));
}

/** "2:14pm" today, "Yesterday 2:14pm", "Sep 23 2:14pm", or "Sep 23, 2025 2:14pm" from another year. */
export function whenWords(iso: string, now: string): string {
  const day = campusDay(iso);
  const today = campusDay(now);
  const ago = daysBetween(day, today);
  const clock = clockWords(iso);
  if (ago <= 0) return clock;
  if (ago === 1) return `Yesterday ${clock}`;
  const sameYear = day.slice(0, 4) === today.slice(0, 4);
  const date = (sameYear ? SHORT_DATE : WITH_YEAR).format(new Date(iso));
  return `${date} ${clock}`;
}

/** Consecutive messages by one person within this long share one header. */
export const RUN_GAP_MS = 5 * 60_000;

/**
 * Whether a message carries on the one drawn right before it, under the same
 * name. A reply starts its own group, with its quote over it. The caller
 * starts one after anything it draws between them: a day, "New", or someone
 * joining, whose name the words would read as.
 */
export function continuesRun(
  prev: ChatMessage | undefined,
  item: ChatMessage,
): boolean {
  return (
    prev !== undefined &&
    campusDay(prev.createdAt) === campusDay(item.createdAt) &&
    item.replyTo === null &&
    prev.author.directoryId === item.author.directoryId &&
    Date.parse(item.createdAt) - Date.parse(prev.createdAt) < RUN_GAP_MS
  );
}

/**
 * A message group's time, as Discord heads one: "Today at 4:27am", "Yesterday
 * at 9:10pm", "Dec 3 at 4:27am", and "Dec 3, 2025 at 4:27am" from another year.
 * College Park time, in the app's own clock words.
 */
export function messageTimeWords(iso: string, now: string): string {
  const day = campusDay(iso);
  const today = campusDay(now);
  const ago = daysBetween(day, today);
  const clock = clockWords(iso);
  if (ago <= 0) return `Today at ${clock}`;
  if (ago === 1) return `Yesterday at ${clock}`;
  const date =
    day.slice(0, 4) === today.slice(0, 4)
      ? SHORT_DATE.format(new Date(iso))
      : WITH_YEAR.format(new Date(iso));
  return `${date} at ${clock}`;
}

/** "1 person", "42 people". */
export function peopleWords(n: number): string {
  return `${n} ${n === 1 ? "person" : "people"}`;
}

/** "Noor is typing…", "Noor and Sam are typing…", "4 people are typing…". */
export function typingWords(names: readonly string[]): string {
  const first = names.map((n) => n.trim().split(/\s+/)[0] ?? n);
  if (first.length === 0) return "";
  if (first.length === 1) return `${first[0]} is typing…`;
  if (first.length === 2) return `${first[0]} and ${first[1]} are typing…`;
  return `${first.length} people are typing…`;
}

/** What isn't allowed: the plain reason, never a lecture. */
const FILTERED = "Not posted: it looks like it isn't allowed in Chat.";

const HELD: Readonly<Record<Exclude<HeldReason, "checking">, string>> = {
  flagged: FILTERED,
  // Older messages only: chat doesn't hold answers.
  "graded-work": FILTERED,
  repeat: "Not posted: you sent this to other courses in the last hour.",
  flood:
    "Not posted: that's a lot of messages across courses. Try again in a few minutes.",
  reported: "Hidden after reports from several people. Only you can see it.",
};

/**
 * The one plain line under your own message that classmates can't see, or null.
 * Only its author ever sees these, and only when a message really didn't go
 * out: one still being checked reads as sent, since nobody should have to think
 * about a bot reading their message. Classmates get it when the check passes,
 * usually within a second.
 */
export function heldWords(moderation: Moderation): string | null {
  if (moderation.state === "visible") return null;
  if (moderation.state === "removed")
    return "Taken down after review. Only you can see it.";
  if (moderation.reason === "checking") return null;
  return HELD[moderation.reason];
}

/** "30 seconds", "1 minute", "3 hours". */
function waitWords(seconds: number): string {
  if (seconds < 60) return `${seconds} second${seconds === 1 ? "" : "s"}`;
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  const hours = Math.ceil(minutes / 60);
  return `${hours} hour${hours === 1 ? "" : "s"}`;
}

/** What the picker says in place of its grid when a message can't take more. */
export const FULL_REACTIONS_WORDS = `This message has all ${MAX_REACTIONS} reactions it can hold`;

/** Why a send or change didn't go through, in words (never red). */
export function chatErrorWords(
  code: ChatErrorCode,
  retryAfter: number | null = null,
  until: string | null = null,
): string {
  switch (code) {
    case "slow-down":
      // The owner's stop: when it ends, not why (V2 §10; DESIGN §5).
      if (until) return `You can't post in Chat until ${stopEndWords(until)}.`;
      return retryAfter
        ? `You're sending fast. Try again in ${waitWords(retryAfter)}.`
        : "You're sending fast. Try again in a moment.";
    case "read-only":
      return "This room is read-only now, so it can't take new messages.";
    case "not-a-member":
      return "This room is for people with its sections in a schedule.";
    case "not-found":
      return "That message isn't there anymore.";
    case "not-yours":
      return "You can only change your own messages.";
    case "signed-out":
      return "You're signed out. Sign in again to send.";
    case "old-client":
      return "Terpsicle was updated. Reload to keep chatting.";
    case "bad-frame":
      return "That didn't send. Try again.";
    case "full":
      return `${FULL_REACTIONS_WORDS}.`;
  }
}

/**
 * Report reasons, in the order the form lists them: abuse only. "Something
 * else" asks for a note.
 */
export const CHAT_REPORT_REASON_WORDS: Readonly<
  Record<ChatReportReason, string>
> = {
  hate: "Harassment or hate",
  threat: "A threat",
  sexual: "Sexual content",
  spam: "Spam",
  "personal-info": "Someone's private info",
  other: "Something else",
};

/** "3 unread", for a count's accessible name. */
export function unreadWords(n: number): string {
  return `${n} unread`;
}
