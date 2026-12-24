import type { QueryClient } from "@tanstack/react-query";
import { clientConfig } from "~/lib/config";
import { useCatalog } from "~/state/catalog-store";
import { createDataSource } from "~/state/data-source";
import { TerpsicleDb } from "~/state/db";
import { fourYearLinkDb } from "~/state/four-year-link";
import { earlierSaves } from "~/state/leaving";
import { hydrate } from "~/state/persist";
import { connectPublished } from "~/state/query/published";
import { trackCatalogEvent } from "./actions";

// What the scheduler draws first, read while its route loads instead of once
// it has drawn: this browser's plans, and the term list. Drawn without them,
// the whole page was drawn three times over before a slow phone showed
// anything but the empty week (README.md, "Speed").

/**
 * The longest the page waits for them before drawing anyway. They're nearly
 * always in by then; what isn't comes in as it did, to a page already drawn.
 */
const WAIT_MS = 400;

export type SavedRead = {
  readonly db: TerpsicleDb;
  /** Done once it's in the stores. */
  readonly read: Promise<void>;
  /** The page has gone: what's still being read mustn't reach the stores. */
  readonly drop: () => void;
};

let saved: SavedRead | null = null;

/** Connects the catalog to its published files, unless it already is. */
export async function connectCatalog(
  client: QueryClient,
  cancelled: () => boolean = () => false,
): Promise<void> {
  if (useCatalog.getState().client === client) return;
  const source = await createDataSource(clientConfig);
  if (cancelled() || useCatalog.getState().client === client) return;
  // Every published file is a query in the page's client, saved on this
  // device (DATA.md §5.5); mock and live keep apart by their keys.
  useCatalog.getState().connect(client, source, { onEvent: trackCatalogEvent });
  connectPublished(source);
}

/**
 * Reads this browser's plans and prefs into the stores (hydrate's `hold`), once
 * what the last page changed is saved (~/state/leaving).
 */
export function readSaved(): SavedRead {
  const db = new TerpsicleDb();
  let dropped = false;
  const read = earlierSaves().then(async () => {
    if (!dropped) await hydrate(db, { hold: true, cancelled: () => dropped });
  });
  // Whoever waits for it says what went wrong (./boot).
  read.catch(() => {});
  return {
    db,
    read,
    drop: () => {
      dropped = true;
    },
  };
}

/**
 * Starts reading, and waits a moment for it. Leaving before the page draws
 * cancels its load (`signal`), and what was read goes with it: by the time
 * anyone's back it could be out of date, or someone else's.
 */
export async function readAhead(
  client: QueryClient,
  signal: AbortSignal,
): Promise<void> {
  if (signal.aborted) return;
  saved = readSaved();
  signal.addEventListener("abort", dropSavedRead, { once: true });
  // The first visit's card looks here for the term's courses.
  fourYearLinkDb()
    .open()
    .catch(() => {});
  const terms = connectCatalog(client).then(() =>
    useCatalog.getState().loadTerms(),
  );
  await Promise.race([
    Promise.allSettled([saved.read, terms]),
    new Promise((resolve) => setTimeout(resolve, WAIT_MS)),
  ]);
}

/** What's being read for the page now drawing, once; null if nothing is. */
export function takeSavedRead(): SavedRead | null {
  const taken = saved;
  saved = null;
  return taken;
}

/** Forgets what's been read, unless a page has taken it: the next reads its own. */
function dropSavedRead(): void {
  const left = takeSavedRead();
  left?.drop();
  left?.db.close();
}
