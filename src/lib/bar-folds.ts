// Which parts of a bar show and which fold (`data-bar-crowd` on <html>):
// one order the parts come back in as the bar's room grows, and the first
// so many of it shown, so that (review round 20):
//   (a) nothing folded would fit: whatever is folded needs more than the
//       bar's empty room less `SPARE`;
//   (b) a wider window never shows less: what shows is a prefix of the
//       order, and the room grows one for one with the window.
// Shared by the scheduler's bar (~/features/schedule/bar-room) and every
// other page's (~/components/app-bar).

/**
 * The room a part must leave to show: the bar's gap between groups
 * (docs/RULES.md, L6), so a part never shows hard against the next.
 */
export const SPARE = 8;

/** Something that can come back: a part, a step of the term, a tab. */
export type Comer = {
  id: string;
  /** Among equally costly ones, the lower comes first. */
  rank: number;
  /** What must show before it can (the term's tag before its long form). */
  after?: string;
};

/**
 * The order things come back in as the bar's room grows, and how short the
 * bar falls with the first `m` of it shown (`short[m]`; below 0, room to
 * spare): at each step, of what can come, the one that costs the bar the
 * least room, measured with everything before it shown (`short`), so
 * whatever is still folded at any step costs at least what the next one
 * does. `idle`: what took no room at the first step, with all else
 * folded (a part a bar doesn't draw at this width). A fixed order can't promise "nothing folded would fit" (review
 * rounds 17–20: the credits, the chip and Feedback's word folded beside
 * 140–310px of empty bar, because they gave way before a tab and came
 * back only where a wider window didn't fold them).
 */
export function comeOrder(
  comers: readonly Comer[],
  short: (shown: readonly string[]) => number,
): { order: string[]; short: number[]; idle: string[] } {
  const order: string[] = [];
  const shorts = [short(order)];
  // What takes no room with all else folded: not this bar's here.
  const idle: string[] = [];
  const left = [...comers];
  while (left.length > 0) {
    let best: { comer: Comer; short: number } | null = null;
    for (const comer of left) {
      if (comer.after !== undefined && !order.includes(comer.after)) continue;
      const s = short([...order, comer.id]);
      if (order.length === 0 && Math.abs(s - (shorts[0] ?? 0)) < 0.5)
        idle.push(comer.id);
      if (
        best === null ||
        s < best.short - 0.01 ||
        (Math.abs(s - best.short) <= 0.01 && comer.rank < best.comer.rank)
      )
        best = { comer, short: s };
    }
    // What's left waits on something that never comes: it stays folded.
    if (best === null) break;
    order.push(best.comer.id);
    shorts.push(best.short);
    left.splice(left.indexOf(best.comer), 1);
  }
  return { order, short: shorts, idle };
}

/**
 * How many of the order show at `width`, where the bar falls `short[m]`
 * short with the first `m` shown, and the window width from which each
 * shows (`from[i]`, the order's `i`th): the most that leave `SPARE`. The
 * bar's room grows one for one with the window, so the `i`th shows from
 * where some `m > i` first leaves that spare, and never folds wider (b).
 */
export function settle(
  width: number,
  short: readonly number[],
): { shown: number; from: number[] } {
  let shown = 0;
  for (const [m, s] of short.entries()) if (s <= -SPARE) shown = m;
  const from: number[] = [];
  let least = Number.POSITIVE_INFINITY;
  for (let m = short.length - 1; m >= 1; m--) {
    least = Math.min(least, short[m] ?? Number.POSITIVE_INFINITY);
    from[m - 1] = Math.ceil((width + least + SPARE) * 100) / 100;
  }
  return { shown, from };
}

/**
 * What folds here joined with what folds where the next band starts
 * (`floor`): a narrower window folds at least what a wider one does (b),
 * across the bands where the bar's parts differ by CSS (a phone's, a
 * tablet's, from 1024px).
 */
export function withFloor(
  folds: readonly number[],
  floor: readonly number[],
): number[] {
  return [...new Set([...folds, ...floor])].sort((a, b) => a - b);
}
