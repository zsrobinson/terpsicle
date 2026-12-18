import { useEffect, useState } from "react";
import {
  type HomeRowsPart,
  type HomeSnapshot,
  HomeSnapshotSchema,
} from "~/core/schema/home-snapshot";

// Home's snapshot (~/core/schema/home-snapshot): what the last visit settled
// on, read before the first paint so this visit starts in that shape (the
// frame's own snapshot is ~/lib/boot-hints'). Home renders only in the
// browser, so its first render can read it. Each part writes its row count
// once it's known.

/** Where it's kept, on this device only. */
export const HOME_SNAPSHOT_KEY = "terpsicle:home";

/** The snapshot as stored, checked: anything that doesn't read is dropped. */
export function readHomeSnapshot(): HomeSnapshot {
  try {
    const parsed = HomeSnapshotSchema.safeParse(
      JSON.parse(localStorage.getItem(HOME_SNAPSHOT_KEY) ?? "null"),
    );
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

/** Changes what the next visit starts from; nothing is written when nothing changes. */
export function rememberHome(change: (s: HomeSnapshot) => HomeSnapshot): void {
  const before = readHomeSnapshot();
  const after = change(before);
  if (JSON.stringify(after) === JSON.stringify(before)) return;
  try {
    localStorage.setItem(HOME_SNAPSHOT_KEY, JSON.stringify(after));
  } catch {
    // Storage blocked: every visit starts from the defaults.
  }
}

/** The snapshot as this visit found it: read once, before the first paint. */
export function useHomeSnapshot(): HomeSnapshot {
  const [snapshot] = useState(readHomeSnapshot);
  return snapshot;
}

/** How many rows a part reserves while it loads: the last visit's count, else `fallback`. */
export function reservedRows(
  snapshot: HomeSnapshot,
  part: HomeRowsPart,
  fallback = 1,
): number {
  return snapshot.rows?.[part] ?? fallback;
}

/** Remembers a part's row count for the next visit, once it's known (null: not yet). */
export function useRememberRows(part: HomeRowsPart, count: number | null) {
  useEffect(() => {
    if (count === null) return;
    rememberHome((s) => ({ ...s, rows: { ...s.rows, [part]: count } }));
  }, [part, count]);
}

/** Remembers the columns every part asked for, once they've all answered (null: not yet). */
export function useRememberColumns(columns: 1 | 2 | null) {
  useEffect(() => {
    if (columns === null) return;
    rememberHome((s) => ({ ...s, columns }));
  }, [columns]);
}

/** How long a first visit holds back what's under a part of unknown height. */
export const FIRST_VISIT_HOLD_MS = 3000;

/**
 * Whether to hold back what's under a part still loading whose height no
 * visit has remembered yet (a first visit on this device): what comes in
 * late appears, and appearing moves nothing, where growing would push
 * everything under it. Never longer than `FIRST_VISIT_HOLD_MS`, so a part
 * that never answers can't keep the rest of Home away.
 */
export function useHoldBelow(unsettled: boolean): boolean {
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!unsettled || waited) return;
    const timer = setTimeout(() => setWaited(true), FIRST_VISIT_HOLD_MS);
    return () => clearTimeout(timer);
  }, [unsettled, waited]);
  return unsettled && !waited;
}
