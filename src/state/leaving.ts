import type { TerpsicleDb } from "./db";

// What the scheduler was still saving as it was left. Leaving doesn't wait for
// it. Whoever reads IndexedDB next does (Schedule again, signing out), or it
// would read, or clear, what was there before the last change.

/** Longer than any save: one the browser never answers holds nothing up for good. */
const MAX_WAIT_MS = 3_000;

let leaving: Promise<void> | null = null;

/** Closes a page's database once `saves` are in: closed under them, they'd be lost. */
export function closeAfter(db: TerpsicleDb, saves: Promise<unknown>): void {
  const mine: Promise<void> = Promise.allSettled([leaving, saves]).then(() => {
    db.close();
    if (leaving === mine) leaving = null;
  });
  leaving = mine;
}

/** Resolves once what earlier visits were saving is in. */
export async function earlierSaves(): Promise<void> {
  if (!leaving) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    leaving,
    new Promise((resolve) => {
      timer = setTimeout(resolve, MAX_WAIT_MS);
    }),
  ]);
  clearTimeout(timer);
}
