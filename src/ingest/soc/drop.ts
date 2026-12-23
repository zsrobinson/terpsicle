// Testudo sometimes answers 200 with nothing, or only part, of what it had a
// minute earlier: on 2026-12-14, during its nightly reload, five departments'
// sections came back empty and 303 sections read as cancelled for five
// minutes. A sudden drop is held back like a failed read (DATA.md §2.4).

/**
 * A drop still there this long after the last good read is what Testudo
 * means, so it's published. Long, because a kept department's `seatsAsOf` is
 * Testudo's stamp, which can be hours old overnight, when it reloads.
 */
export const DROP_HOLD_MS = 12 * 3600 * 1000;

/** From this many on, losing more than half at once is a sharp drop; below it, only losing all. */
const SHARP_DROP_FROM = 10;

/**
 * Throws when Testudo's answer lost everything, or more than half, of what
 * the last good read had. `lastReadAt` is when that read was (ISO).
 */
export function assertNoSharpDrop(options: {
  /** "sections", "courses": for the message. */
  what: string;
  before: number;
  after: number;
  lastReadAt: string | null;
  now: Date;
}): void {
  const { what, before, after, lastReadAt, now } = options;
  if (before === 0 || lastReadAt === null) return;
  const sharp =
    after === 0 || (before >= SHARP_DROP_FROM && after < before / 2);
  if (!sharp || now.getTime() - Date.parse(lastReadAt) >= DROP_HOLD_MS) return;
  throw new Error(
    `held back: Testudo listed ${after} ${what} where the last read had ${before}`,
  );
}
