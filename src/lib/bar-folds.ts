// Which parts of a bar fold (`data-bar-crowd` on <html>): every part up to
// the least level at which the bar fits, then each earlier one brought back
// wherever it still fits whole. Shared by the scheduler's bar
// (~/features/schedule/bar-room) and every other page's (~/components/app-bar).

/** Less than this short of a fit still fits: measuring's noise. */
const FIT_GIVE = 0.1;

/**
 * The room a part folded earlier needs to spare before it comes back, so
 * the text face can't decide it: a first visit whose Geist came too late
 * keeps the fallback face, its words ~20px narrower across the bar, and
 * brought the credits back 12s in where the head script had drawn them
 * folded (review round 17's gate).
 */
export const BACK_ROOM = 32;

/**
 * What folds at `level`: every part up to it, then each earlier one brought
 * back, the latest first, wherever the bar still `fits` with it whole
 * (review round 17: the credits and the chip hidden beside 311px of empty
 * bar, because the product tabs had to fold). The parts fold in their
 * order and come back in reverse, so what shows is still the order's.
 */
export function restoreFolds(
  level: number,
  fits: (folded: readonly number[]) => boolean,
): number[] {
  let folded = Array.from({ length: level }, (_, i) => i + 1);
  for (let part = level - 1; part >= 1; part--) {
    const without = folded.filter((p) => p !== part);
    if (fits(without)) folded = without;
  }
  return folded;
}

/**
 * Each part's threshold where some came back (`restoreFolds`): a folded
 * part keeps the level's, and one brought back folds only once the window
 * loses the room `spare` it has now, less `BACK_ROOM`, so the head script
 * folds the same parts at this width as the bar settles on.
 */
export function foldThresholds(
  width: number,
  levels: readonly number[],
  folds: readonly number[],
  spare: number,
): number[] {
  const deepest = Math.max(0, ...folds);
  return levels.map((at, i) =>
    i + 1 < deepest && !folds.includes(i + 1)
      ? Math.round((width - spare + BACK_ROOM - FIT_GIVE) * 100) / 100
      : at,
  );
}
