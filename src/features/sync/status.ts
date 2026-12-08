import { create } from "zustand";
import type { SyncStatusWord } from "~/core/sync/save-state";

// Plan sync's state for the save dot and the account menu. Tiny on purpose:
// it's in the scheduler's eager bundle. The engine that sets it loads only
// once someone is signed in (scripts/check-bundle.ts); the dot's words are
// ~/core/sync/save-state's.

/** Plan sync's status: the save dot's words for it (~/core/sync/save-state). */
export type SyncStatus = SyncStatusWord;

export interface SyncStatusState {
  status: SyncStatus;
  /** When the account last took a save on this page (the save dot's "2 minutes ago"). */
  savedAt: number | null;
  /** Checks with the account now; set while the engine runs. */
  syncNow: (() => void) | null;
}

export const useSyncStatus = create<SyncStatusState>()(() => ({
  status: "off",
  savedAt: null,
  syncNow: null,
}));

export function setSyncStatus(status: SyncStatus): void {
  if (useSyncStatus.getState().status === status) return;
  useSyncStatus.setState(
    status === "saved" ? { status, savedAt: Date.now() } : { status },
  );
}

/**
 * Set at every sign-out (eagerly, so it can't be missed): the next engine
 * start forgets the old sync state, so plans edited while signed out join the
 * account like a first sign-in (V2 §4.7) instead of being taken for saved.
 */
export const SYNC_RESET_KEY = "terpsicle:sync-reset";

/**
 * A window event: the account's changes have landed in this browser's
 * IndexedDB. For a page that reads IndexedDB itself rather than through a
 * store sync applies to (Home); here, so listening doesn't load the engine.
 */
export const SYNC_CHANGED_EVENT = "terpsicle:sync-changed";
