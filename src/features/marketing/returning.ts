import {
  hasOwnWork,
  RETURNING_FLAG_KEY,
  type SavedWork,
  SCHEDULE_PATH,
  STAY_PARAM,
  shouldSkipMarketing,
} from "~/core/routing";
import { LOCAL_DB_NAME } from "~/core/schema";

// The browser's half of the rule for `/` (docs/V2.md §2; the Worker handles
// the session cookie in src/server/routing.ts). A head script on `/` checks
// the returning flag synchronously, before first paint. Without the flag
// (storage cleared, or only a four-year plan here, which doesn't set it) it
// looks in IndexedDB for something of their own, keeping the page hidden
// meanwhile so nobody headed to the scheduler sees the marketing page flash
// by. No Dexie on `/`: a raw read.
//
// Back and Forward always land on the page. In the app they're the router's,
// and its route has no redirect: nothing in the app links to a bare `/`
// (`/?stay`, a plain link, does), so no other move inside the app gets there.
// From another site they load the page again, and the script below looks at
// how it was loaded.

/** Longest the page stays hidden while IndexedDB answers (V2.md §2). */
export const RETURNING_CHECK_TIMEOUT_MS = 150;

/**
 * Calls `done` with whether anything saved here is someone's own (`isOwn`,
 * which is `hasOwnWork`): false when there's no database or it can't be
 * read. Never creates the database.
 *
 * Stringified into the head of `/`, so it must be self-contained: no
 * imports, no references to anything else in this module.
 */
export function readOwnWork(
  dbName: string,
  isOwn: typeof hasOwnWork,
  done: (own: boolean) => void,
) {
  let answered = false;
  const answer = (own: boolean) => {
    if (answered) return;
    answered = true;
    done(own);
  };
  try {
    const request = indexedDB.open(dbName);
    // No database yet: abort, so this check doesn't create an empty one.
    request.onupgradeneeded = () => request.transaction?.abort();
    request.onerror = () => answer(false);
    request.onblocked = () => answer(false);
    request.onsuccess = () => {
      const db = request.result;
      const end = (own: boolean) => {
        db.close();
        answer(own);
      };
      try {
        const work: SavedWork = { plans: [], blocks: [], fourYear: [] };
        // A database from before four-year plans has no table for them.
        const stores = (["plans", "blocks", "fourYear"] as const).filter(
          (name) => db.objectStoreNames.contains(name),
        );
        const tx = db.transaction(stores, "readonly");
        for (const name of stores) {
          const rows = tx.objectStore(name).getAll();
          rows.onsuccess = () => {
            work[name] = rows.result;
          };
        }
        tx.oncomplete = () => end(isOwn(work));
        tx.onabort = () => end(false);
      } catch {
        // None of the tables: `transaction` won't take an empty list.
        end(false);
      }
    };
  } catch {
    // IndexedDB missing or blocked (some private modes).
    answer(false);
  }
}

/**
 * Marks this browser as returning once it holds something of someone's own.
 * The scheduler calls it whenever its schedules or blocks change; signing
 * out with "remove plans" clears it.
 */
export function markReturning(work: SavedWork): void {
  if (!hasOwnWork(work)) return;
  try {
    window.localStorage.setItem(RETURNING_FLAG_KEY, "1");
  } catch {
    // Storage blocked: `/` looks in IndexedDB.
  }
}

// Stringified into the head of `/`, so it must be self-contained.
function checkReturning(
  dbName: string,
  flagKey: string,
  stayParam: string,
  target: string,
  timeoutMs: number,
  read: typeof readOwnWork,
  isOwn: typeof hasOwnWork,
  decide: typeof shouldSkipMarketing,
) {
  // Once per document. TanStack's <HeadContent> runs a head script again
  // after hydration when the client's copy of its text differs from the
  // server's (the two builds print functions differently); a second run
  // would hide the page again after it had shown.
  const w = window as unknown as Record<string, unknown>;
  if (w.__terpsicleReturningCheck) return;
  w.__terpsicleReturningCheck = true;
  const root = document.documentElement;
  if (new URLSearchParams(window.location.search).has(stayParam)) return;
  const [load] = performance.getEntriesByType("navigation");
  const byHistory =
    (load as PerformanceNavigationTiming | undefined)?.type === "back_forward";
  let returningFlag = false;
  try {
    returningFlag = window.localStorage.getItem(flagKey) === "1";
  } catch {
    // Storage blocked: look in IndexedDB instead.
  }
  const skips = (ownWork: boolean | null) =>
    decide({ byHistory, hasSessionCookie: false, returningFlag, ownWork });
  // Nothing saved could change the answer: show the page as it is.
  if (!skips(true)) return;
  // styles.css hides the body while this is set.
  root.setAttribute("data-landing", "checking");
  const go = () => window.location.replace(target + window.location.search);
  if (skips(null)) {
    go();
    return;
  }
  const show = () => root.removeAttribute("data-landing");
  const timer = setTimeout(show, timeoutMs);
  read(dbName, isOwn, (ownWork) => {
    clearTimeout(timer);
    if (!skips(ownWork)) {
      show();
      return;
    }
    try {
      window.localStorage.setItem(flagKey, "1");
    } catch {
      // Storage blocked: the next visit looks again.
    }
    // Even past the timeout: someone with plans belongs in the scheduler.
    go();
  });
}

/** The head script for `/` (docs/V2.md §2, rule 3). */
export const returningCheckScript = `(${checkReturning.toString()})(${[
  LOCAL_DB_NAME,
  RETURNING_FLAG_KEY,
  STAY_PARAM,
  SCHEDULE_PATH,
]
  .map((s) => JSON.stringify(s))
  .join(
    ",",
  )},${RETURNING_CHECK_TIMEOUT_MS},${readOwnWork.toString()},${hasOwnWork.toString()},${shouldSkipMarketing.toString()});`;
