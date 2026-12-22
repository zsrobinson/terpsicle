import type { AcademicCalendar, IsoDate, Term, TermId } from "../schema";
import { campusDate, formatShortDate } from "../time/format";
import { chatRetention } from "./retention";

// A past term's rooms (V2.md §8.4): once a term's rooms turn read-only,
// Chat moves on to the next term (`chatTerm`), but the rooms stay readable
// until they're deleted. These are the terms in that window, which the
// chat list's last row and a link naming the term open, to read.

export type PastChatTerm = {
  readonly termId: TermId;
  /** Testudo's name for it ("Fall 2026"). */
  readonly name: string;
  /** The last day in College Park its rooms can be read. */
  readonly readableThrough: IsoDate;
};

/**
 * The terms whose rooms are read-only and not yet deleted at `now`, by the
 * object's own times (`chatRetention`), newest first. Only a published
 * calendar counts: an archived term without one turns read-only when its
 * object first hears so, a date the browser can't know, so there's no
 * "until" to promise. Never Chat's own term.
 */
export function pastChatTerms(
  now: number,
  terms: readonly Term[],
  calendars: readonly AcademicCalendar[],
  chatTermId: TermId | null,
): PastChatTerm[] {
  const past: PastChatTerm[] = [];
  for (const term of terms) {
    if (term.id === chatTermId) continue;
    const calendar = calendars.find((c) => c.termId === term.id);
    if (calendar?.status !== "published") continue;
    const retention = chatRetention(calendar, term, now);
    if (!retention || now < retention.readOnlyAt || now >= retention.deleteAt)
      continue;
    past.push({
      termId: term.id,
      name: term.name,
      readableThrough: campusDate(
        new Date(retention.deleteAt - 1).toISOString(),
      ),
    });
  }
  return past.sort((a, b) => b.termId.localeCompare(a.termId));
}

/** "Fall 2026 · read-only until Feb 19": the chat list's row for it. */
export function pastTermRowWords(past: PastChatTerm): string {
  return `${past.name} · read-only until ${formatShortDate(past.readableThrough)}`;
}

/** Where a past term's room would take a message. */
export function pastTermRoomWords(past: PastChatTerm): string {
  return `This term's over. The rooms stay readable until ${formatShortDate(past.readableThrough)}.`;
}
