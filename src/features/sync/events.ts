// What plan sync tells the page it runs on, for a page that reads IndexedDB
// itself rather than through a store sync applies to (Home): its own module,
// so listening doesn't load the engine.

/** A window event: the account's changes have landed in this browser's IndexedDB. */
export const SYNC_CHANGED_EVENT = "terpsicle:sync-changed";
