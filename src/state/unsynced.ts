import type { DocKey } from "~/core/sync/docs";
import type { TerpsicleDb } from "./db";

/**
 * Marks docs the person changed as unsaved to the account this device last
 * synced with, whether or not plan sync is running on the page: it can start
 * much later (offline, a session that ran out), and a doc with no mark reads
 * as saved, so the change would never be sent and the next pull would replace
 * it. Nothing on a device with no account: its first sign-in joins
 * everything. Call it after the docs themselves are written.
 */
export async function markUnsynced(
  db: TerpsicleDb,
  keys: readonly DocKey[],
): Promise<void> {
  await db.transaction("rw", [db.settings, db.syncDocs], async () => {
    if (!(await db.settings.get("sync"))) return;
    const rows = await db.syncDocs.bulkGet([...keys]);
    await db.syncDocs.bulkPut(
      keys.map((key, i) => ({
        ...(rows[i] ?? { key, rev: 0, inFlight: false }),
        dirty: true,
      })),
    );
  });
}
