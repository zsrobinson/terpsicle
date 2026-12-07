import {
  DEFAULT_TRAVEL_SETTINGS,
  type TravelSettings,
  TravelSettingsSchema,
} from "~/core/schema";
import { TerpsicleDb } from "~/state/db";
import { useLiveQuery } from "~/state/four-year-link";
import { settingsSummary } from "./connection-list";

// The travel settings saved in this browser, read straight from IndexedDB
// for a page that doesn't load the scheduler's stores (Settings' list), the
// way Plan reads the main plan. A live query, so a change in another tab
// shows without a reload. Settings loads this module after its first paint
// (it opens Dexie), so its list doesn't wait for it.

let shared: TerpsicleDb | null = null;

/** The saved travel settings, or the defaults where none are saved. */
export async function readSavedTravel(
  db: TerpsicleDb,
): Promise<TravelSettings> {
  const row = await db.settings.get("travel");
  const parsed = TravelSettingsSchema.safeParse(row?.value);
  return parsed.success ? parsed.data : DEFAULT_TRAVEL_SETTINGS;
}

/** This browser's travel settings; `undefined` until IndexedDB answers. */
export function useSavedTravel(): TravelSettings | undefined {
  return useLiveQuery("travel", () => {
    shared ??= new TerpsicleDb();
    return readSavedTravel(shared);
  });
}

/**
 * "Typical pace · +2 min a trip · standard routes", as the Travel tab says
 * it; `fallback` until IndexedDB answers, or where it can't.
 */
export function SavedTravelSummary({ fallback }: { fallback: string }) {
  const travel = useSavedTravel();
  return <>{travel ? settingsSummary(travel) : fallback}</>;
}
