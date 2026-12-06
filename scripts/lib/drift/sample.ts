// Which departments a drift-check run reads (docs/ACCURACY.md). Runs are
// stateless: the run's time slot picks a window of each term's department
// list, so runs every `intervalMinutes` cover every department in about a
// day without remembering anything between them.

export const DAY_MINUTES = 24 * 60;

/** Departments per term per run so that a day of runs covers all `count`. */
export function perRun(count: number, intervalMinutes: number): number {
  const runsPerDay = Math.max(1, Math.floor(DAY_MINUTES / intervalMinutes));
  return Math.max(1, Math.ceil(count / runsPerDay));
}

/**
 * The run's window of `depts` (sorted first, so every run agrees on the
 * order): slot `floor(now / interval)` takes the `size` departments after
 * the previous slot's, wrapping around.
 */
export function rotatingSample(
  depts: readonly string[],
  now: Date,
  intervalMinutes: number,
  size = perRun(depts.length, intervalMinutes),
): string[] {
  const sorted = [...new Set(depts)].sort();
  if (sorted.length === 0) return [];
  const take = Math.min(size, sorted.length);
  const slot = Math.floor(now.getTime() / (intervalMinutes * 60_000));
  const start = (slot * take) % sorted.length;
  return Array.from(
    { length: take },
    // biome-ignore lint/style/noNonNullAssertion: the index is taken modulo the length.
    (_, i) => sorted[(start + i) % sorted.length]!,
  );
}
