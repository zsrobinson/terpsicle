import { z } from "zod";

/** Families of published files; each has its own schema version. */
export const SchemaFamilySchema = z.enum([
  "catalog",
  "planetterp",
  "geo",
  "calendar",
  "courses",
  "reviews",
  "history",
]);
export type SchemaFamily = z.infer<typeof SchemaFamilySchema>;

/**
 * One version per family of published files. Bump a family only for a
 * breaking change (a field removed, renamed or retyped, or a meaning changed);
 * additive optional fields don't bump, because readers strip unknown keys.
 * A bump makes clients drop their cache for that family and refetch.
 * See docs/DATA.md §2.3.
 */
export const SCHEMA_VERSIONS = {
  catalog: 1,
  planetterp: 1,
  geo: 1,
  calendar: 1,
  courses: 1,
  reviews: 1,
  history: 1,
} as const satisfies Record<SchemaFamily, number>;

/**
 * Read this before the full schema: a client that finds a newer version than
 * its own is stale and reloads; one that finds an older version keeps its cache.
 */
export const WireEnvelopeSchema = z.object({
  schemaVersion: z.number().int().positive(),
});
export type WireEnvelope = z.infer<typeof WireEnvelopeSchema>;

/** Version of the routes binary layout (its header, not `SCHEMA_VERSIONS.geo`). */
export const ROUTES_BINARY_VERSION = 1;

/** Share-link payload version (`v` field). */
export const SHARE_PAYLOAD_VERSION = 1;

/**
 * A four-year share link's version: the number before the dot in its
 * `plan` value (`2.eJx…`). Each version has its own wire schema, kept for
 * as long as links made with it may be opened (~/core/share/four-year-share).
 * - 2: transfer and AP credit keeps its kind, its placeholder and the course
 *   it counts as.
 */
export const FOUR_YEAR_SHARE_VERSION = 2;

/**
 * Dexie database. Bump with an upgrade function whenever a table's shape
 * changes.
 * - 2: plan sync's `syncDocs`; `seatAlerts` moved to a settings row.
 * - 3: Terpsicle Plan's `fourYear` table, and the sync cursor back to 0.
 * - 4: the sync cursor back to 0 again, once sync carries four-year docs.
 * - 5: the Register tab's ticks move from localStorage into plans'
 *   `registered`.
 * - 6: the `chatPlans` settings row becomes `mainPlans` (each term's main
 *   plan).
 */
export const LOCAL_DB_NAME = "terpsicle";
export const LOCAL_DB_VERSION = 7;
