// Which parts of a bar fold (`data-bar-crowd` on <html>): every part up to
// the least level at which the bar fits, then each earlier one brought back
// wherever it still fits whole. Shared by the scheduler's bar
// (~/features/schedule/bar-room) and every other page's (~/components/app-bar).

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

/** The widest window a bar is decided for: past it, nothing folds. */
const WIDEST = 2560;
/**
 * The narrowest window a bar is weighed at, a phone's: each part's
 * threshold is kept down to here, for the head script at any width.
 */
const NARROWEST = 320;

/**
 * What folds at `width`, and below which width each part folds, so that a
 * wider window never shows less (the coordinator, review round 19:
 * Feedback a word at 1440 and an icon at 1280 and 1536, signed in, as a
 * tab more showed at each). `decide(delta)` is what would fold `delta`px
 * wider: a bar's room grows one for one with the window, so it's the
 * bar's own decision on its room plus `delta`. A part folds here wherever
 * it would fold at this width or any wider one.
 */
export function monotoneFolds(
  width: number,
  decide: (delta: number) => readonly number[],
): { folds: number[]; thresholds: number[] } {
  // The widest width (as a delta) at which each part folds.
  const last = Array.from({ length: 7 }, () => Number.NEGATIVE_INFINITY);
  for (
    let delta = Math.min(0, NARROWEST - width);
    delta <= WIDEST - width;
    delta++
  )
    for (const part of decide(delta))
      if (part >= 1 && part <= 7) last[part - 1] = delta;
  const thresholds = last.map((delta) =>
    delta === Number.NEGATIVE_INFINITY
      ? 0
      : Math.round((width + delta + 1) * 100) / 100,
  );
  const folds = thresholds
    .map((at, i) => (width < at ? i + 1 : 0))
    .filter((part) => part > 0);
  return { folds, thresholds };
}

/** `fits`, measured once per set of folds (`restoreFolds` asks again). */
export function memoByFolds<T>(
  measure: (folded: readonly number[]) => T,
): (folded: readonly number[]) => T {
  const seen = new Map<string, T>();
  return (folded) => {
    const key = folded.join(" ");
    const hit = seen.get(key);
    if (hit !== undefined) return hit;
    const value = measure(folded);
    seen.set(key, value);
    return value;
  };
}
