import {
  type SeatCounts,
  type SeatTuple,
  type SectionKey,
  seatCountsFromTuple,
} from "../schema";

// Seat words and meter levels (SPEC §3.4). The words are Testudo's fields
// and values, verbatim ("Seats 36 · Open 0 · Waitlist 9"), never rounded
// into "Full" or "2 left" (docs/design/hybrid.md §4); the level, and the
// meter's color, say how close to full that is.

/** The seats file's map, `SeatsFile["seats"]`. A missing key means Testudo shows no counts. */
export type SeatsMap = Readonly<Record<SectionKey, SeatTuple>>;

export function seatCounts(
  seats: SeatsMap | null | undefined,
  key: SectionKey,
): SeatCounts | null {
  const tuple = seats?.[key];
  return tuple ? seatCountsFromTuple(tuple) : null;
}

/**
 * What an open-seats filter keeps, everywhere one is. An unknown count
 * passes: we can't say the section is full.
 */
export function mayBeOpen(
  seats: SeatsMap | null | undefined,
  key: SectionKey,
): boolean {
  return seatCounts(seats, key)?.open !== 0;
}

/**
 * Low means "may fill before you register": 5 or fewer open seats, or 10% or
 * less of the section. The absolute floor decides small sections (a 20-seat
 * discussion with 5 left goes in one registration window); the share decides
 * big lectures, which lose dozens of seats an hour on registration days, so
 * 25 of 300 is already low. Either rule alone misses one of those cases.
 */
export const LOW_SEATS_MAX = 5;
export const LOW_SEATS_SHARE = 0.1;

export type SeatLevel = "unknown" | "open" | "low" | "full";

export function seatLevel(counts: SeatCounts | null): SeatLevel {
  if (counts === null) return "unknown";
  if (counts.open === 0) return "full";
  if (counts.open <= LOW_SEATS_MAX) return "low";
  if (counts.total > 0 && counts.open / counts.total <= LOW_SEATS_SHARE)
    return "low";
  return "open";
}

export type SeatStatus = {
  readonly level: SeatLevel;
  /**
   * Testudo's counts in its words and order: "Seats 36 · Open 12 · Waitlist 0",
   * "Seats 36 · Open 0 · Waitlist unknown · Holdfile 3", or "Seats unknown".
   * Every section's words have the same parts, so rows read alike: a waitlist
   * Testudo doesn't show is "unknown", not left out. A holdfile, which only
   * some sections have, shows where Testudo shows one.
   */
  readonly words: string;
  /** Share of seats taken, 0–1, for the meter; null when unknown. */
  readonly filled: number | null;
};

export function seatStatus(counts: SeatCounts | null): SeatStatus {
  const level = seatLevel(counts);
  if (counts === null) return { level, words: "Seats unknown", filled: null };
  const filled =
    counts.total > 0
      ? Math.min(1, Math.max(0, (counts.total - counts.open) / counts.total))
      : 1;
  const parts = [`Seats ${counts.total}`, `Open ${counts.open}`];
  parts.push(`Waitlist ${counts.waitlist ?? "unknown"}`);
  // Testudo shows a holdfile instead of, or beside, a waitlist for some
  // sections (ARCH271).
  if (counts.holdfile !== null) parts.push(`Holdfile ${counts.holdfile}`);
  const words = parts.join(" · ");
  return { level, words, filled };
}

/** Sections that get a seat-alert bell (SPEC §3.12): low or full. */
export function canWatchSeats(counts: SeatCounts | null): boolean {
  const level = seatLevel(counts);
  return level === "low" || level === "full";
}

/** A course's seats added up over the sections Testudo gives counts for. */
export interface CourseSeatTotals {
  readonly open: number;
  readonly total: number;
  /** Sections with counts; the rest show none on Testudo either. */
  readonly sections: number;
}

/**
 * Open seats across a course's sections, for course details' facts: the sum
 * of Testudo's own counts, null when it gives none for any section.
 */
export function courseSeatTotals(
  seats: SeatsMap | null | undefined,
  keys: readonly SectionKey[],
): CourseSeatTotals | null {
  let open = 0;
  let total = 0;
  let sections = 0;
  for (const key of keys) {
    const counts = seatCounts(seats, key);
    if (!counts) continue;
    open += counts.open;
    total += counts.total;
    sections += 1;
  }
  return sections > 0 ? { open, total, sections } : null;
}
