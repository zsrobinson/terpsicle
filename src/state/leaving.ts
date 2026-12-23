import type { TerpsicleDb } from "./db";

// What a page left behind in this tab: changes still being saved, and undo
// steps. Leaving waits for neither. Whoever reads IndexedDB next (Schedule
// again, signing out) waits for the saves, or it would read, or clear, what
// was there before the last change. Clearing the device takes the steps too.

/** Longer than any save: one the browser never answers holds nothing up for good. */
const MAX_WAIT_MS = 3_000;

const saving = new Set<Promise<void>>();

/** Counts these saves among what's waited for, until they're in or have failed. */
export function noteSaving(saves: Promise<unknown>): void {
  const mine: Promise<void> = saves.then(
    () => void saving.delete(mine),
    () => void saving.delete(mine),
  );
  saving.add(mine);
}

/** Closes a page's database once `saves` are in: closed under them, they'd be lost. */
export function closeAfter(db: TerpsicleDb, saves: Promise<unknown>): void {
  const close = () => db.close();
  noteSaving(saves.then(close, close));
}

/** Resolves once what was being saved is in: true, or false if we gave up waiting. */
export async function earlierSaves(): Promise<boolean> {
  if (saving.size === 0) return true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const done = await Promise.race([
    Promise.all(saving).then(() => true),
    new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(false), MAX_WAIT_MS);
    }),
  ]);
  clearTimeout(timer);
  return done;
}

const forgetting = new Set<() => void>();

/** Called when the device is cleared, for a store that outlives its page. */
export function onDeviceCleared(forget: () => void): void {
  forgetting.add(forget);
}

/** The person removed everything from this device. */
export function deviceCleared(): void {
  for (const forget of forgetting) forget();
}
