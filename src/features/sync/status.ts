import { useEffect, useState } from "react";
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
  /**
   * This device has never read the account it's signed in to: until it has,
   * having nothing here doesn't mean the account has nothing.
   */
  unread: boolean;
}

export const useSyncStatus = create<SyncStatusState>()(() => ({
  status: "off",
  savedAt: null,
  syncNow: null,
  unread: false,
}));

/** How long a page waits for the account before it says it didn't load. */
export const UNREAD_WAIT_MS = 8_000;

/**
 * Where the account's schedules and plans are, on a device that has never read
 * them: on their way, or not to be had just now. Null once they're here, and
 * signed out. A page with nothing to show says that, not that there's nothing.
 * A request that never answers counts as failed after a while: the page can't
 * stay a skeleton until the browser gives up on it.
 */
export function useUnreadAccount(): "reading" | "failed" | null {
  const state = useSyncStatus((s) => {
    if (!s.unread) return null;
    return s.status === "error" || s.status === "offline"
      ? "failed"
      : "reading";
  });
  const reading = state === "reading";
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!reading) return;
    const timer = setTimeout(() => setLate(true), UNREAD_WAIT_MS);
    return () => {
      clearTimeout(timer);
      setLate(false);
    };
  }, [reading]);
  return reading && late ? "failed" : state;
}

/** What a page says for `failed`. */
export const UNREAD_ACCOUNT =
  "We couldn't load your schedules and plans from your account.";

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

/**
 * A window event, the other way round: the account has taken changes from
 * this device. For a page that shows what the server makes of your plans
 * (Chat's rooms), which it may have asked before they got there.
 */
export const SYNC_UPLOADED_EVENT = "terpsicle:sync-uploaded";
