import { z } from "zod";
import { termFileText } from "~/core/catalog/term-file";
import {
  changesKey,
  type DeptChunk,
  DeptChunkSchema,
  deptChunkKey,
  JOBS_PREFIX,
  type Manifest,
  type ManifestDepartment,
  ManifestSchema,
  manifestKey,
  SCHEMA_VERSIONS,
  seatsKey,
  TERMS_KEY,
  termFileKey,
} from "~/core/schema";
import type { BlobStore } from "./blob-store";
import { publishCourseIndex } from "./course-index";
import { contentHash, JSON_TYPE } from "./hash";
import { type HttpClient, MAX_CONCURRENCY, mapLimit } from "./http";
import {
  deleteOrphans,
  type Logger,
  readJson,
  readJsonOrNull,
  updatePointer,
  writeHashed,
  writeJson,
} from "./publish";
import { buildDeptChunk, sectionCourseIds } from "./soc/chunk";
import {
  fetchDepartmentPage,
  fetchDepartments,
  fetchSections,
  fetchTerms,
} from "./soc/client";
import { assertNoSharpDrop } from "./soc/drop";
import type { RawCourseSections } from "./soc/parse-sections";
import { AnyTermsFileSchema, activeTermIds, mergeTerms } from "./soc/terms";

// The catalog job (DATA.md §2–3): Testudo's term list → terms.json, then per
// active term every department page plus its sections → one hashed chunk per
// department and the term manifest. Unchanged departments keep their hash and
// aren't rewritten. Then the course index across every term (course-index.ts).

export interface CatalogOptions {
  http: HttpClient;
  store: BlobStore;
  now: Date;
  log: Logger;
  /** Limit to these terms (scripts); default: every active term. */
  terms?: readonly string[];
  /** Limit to these departments (scripts, tests). Others keep their previous entry. */
  departments?: readonly string[];
  /** Publish the course index after the crawl (default true). */
  courseIndex?: boolean;
}

export interface CatalogResult {
  terms: number;
  archived: number;
  departments: number;
  written: number;
  unchanged: number;
  failed: number;
  courses: number;
  sections: number;
  deleted: number;
  /** Courses in the course index, and its files written this run. */
  indexCourses: number;
  indexWritten: number;
  errors: string[];
}

/** Every building code seen with one room, kept for the buildings job's popup lookups. */
export const BUILDING_ROOMS_KEY = `${JOBS_PREFIX}catalog/building-rooms.json`;
export const BuildingRoomsSchema = z.object({
  codes: z.record(
    z.string(),
    z.object({ room: z.string().nullable(), lastSeen: z.string() }),
  ),
});
export type BuildingRooms = z.infer<typeof BuildingRoomsSchema>;

/** A class seen in a building: one with no room yet keeps the room we know. */
export function noteRoom(
  codes: BuildingRooms["codes"],
  code: string,
  seen: BuildingRooms["codes"][string],
): void {
  codes[code] = { ...seen, room: seen.room ?? codes[code]?.room ?? null };
}

const orphansKey = (termId: string) =>
  `${JOBS_PREFIX}catalog/${termId}/orphans.json`;
const OrphansSchema = z.object({ firstSeen: z.record(z.string(), z.string()) });

export async function runCatalog(
  options: CatalogOptions,
): Promise<CatalogResult> {
  const { http, store, now, log } = options;
  const result: CatalogResult = {
    terms: 0,
    archived: 0,
    departments: 0,
    written: 0,
    unchanged: 0,
    failed: 0,
    courses: 0,
    sections: 0,
    deleted: 0,
    indexCourses: 0,
    indexWritten: 0,
    errors: [],
  };

  const dropdown = await fetchTerms(http);
  const termsFile = await updatePointer(
    store,
    TERMS_KEY,
    AnyTermsFileSchema,
    (current) => mergeTerms(current, dropdown, now),
  );
  // biome-ignore lint/style/noNonNullAssertion: updatePointer returns the written value when `change` returns one.
  const terms = termsFile!;
  result.archived = terms.terms.filter((t) => t.status === "archived").length;

  const wanted = options.terms ? new Set(options.terms) : null;
  const termIds = activeTermIds(terms).filter(
    (id) => !wanted || wanted.has(id),
  );
  const rooms: BuildingRooms["codes"] = {};

  for (const termId of termIds) {
    result.terms++;
    // One term failing (its department list didn't load) mustn't stop the others.
    try {
      await crawlTerm(options, termId, result, rooms);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      result.errors.push(`${termId}: ${message}`);
      options.log.error(`Left ${termId} as it was`, { error: message });
    }
  }
  if (result.terms > 0 && result.departments === 0) {
    throw new Error(
      `No term could be crawled: ${result.errors.slice(0, 3).join("; ")}`,
    );
  }

  if (Object.keys(rooms).length > 0) {
    const previous = await readJsonOrNull(
      store,
      BUILDING_ROOMS_KEY,
      BuildingRoomsSchema,
      log,
    );
    const codes = { ...previous?.codes };
    for (const [code, seen] of Object.entries(rooms))
      noteRoom(codes, code, seen);
    await writeJson(store, BUILDING_ROOMS_KEY, {
      codes,
    } satisfies BuildingRooms);
  }

  if (options.courseIndex !== false) {
    // The catalog is published either way; a failed index keeps its last files.
    try {
      const index = await publishCourseIndex({ store, now, log });
      result.indexCourses = index.courses;
      result.indexWritten = index.written;
      result.deleted += index.deleted;
      result.errors.push(...index.errors);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      result.errors.push(`course index: ${message}`);
      log.error("Left the course index as it was", { error: message });
    }
  }
  return result;
}

async function crawlTerm(
  options: CatalogOptions,
  termId: string,
  result: CatalogResult,
  rooms: BuildingRooms["codes"],
): Promise<void> {
  const { http, store, now, log } = options;
  const previous = await readJson(
    store,
    manifestKey(termId),
    ManifestSchema,
  ).catch((error: unknown) => {
    log.warn(`Rebuilding ${termId}: previous manifest unreadable`, {
      error: String(error),
    });
    return null;
  });
  // A schema bump republishes everything (DATA.md §2.3).
  const previousDepts = new Map(
    previous?.schemaVersion === SCHEMA_VERSIONS.catalog
      ? previous.departments.map((d) => [d.code, d])
      : [],
  );

  /**
   * Each department's JSON as crawled, for the term's one file. Text, not
   * objects: a whole term of those takes a good part of a Worker's memory.
   */
  const crawled = new Map<string, string>();
  const listed = await fetchDepartments(http, termId);
  assertNoSharpDrop({
    what: "departments",
    before: previousDepts.size,
    after: listed.length,
    lastReadAt: previous?.catalogCrawledAt ?? null,
    now,
  });
  const onlyDepts = options.departments ? new Set(options.departments) : null;
  const entries = await mapLimit(listed, MAX_CONCURRENCY, async (dept) => {
    const prior = previousDepts.get(dept.code) ?? null;
    if (onlyDepts && !onlyDepts.has(dept.code)) return prior;
    try {
      return await crawlDepartment(
        options,
        termId,
        dept,
        prior,
        result,
        rooms,
        {
          // When the prior entry's courses were last read.
          lastReadAt: prior?.catalogAsOf ?? previous?.catalogCrawledAt ?? null,
        },
        (chunk) => crawled.set(dept.code, JSON.stringify(chunk)),
      );
    } catch (error) {
      result.failed++;
      const message = error instanceof Error ? error.message : String(error);
      result.errors.push(`${termId} ${dept.code}: ${message}`);
      log.error(`Kept the previous ${termId} ${dept.code}`, { error: message });
      // Say how old the kept courses are (DATA.md §2.4): from the last crawl
      // that read them, which is the previous one unless that failed too.
      return prior && previous
        ? {
            ...prior,
            catalogAsOf: prior.catalogAsOf ?? previous.catalogCrawledAt,
          }
        : prior;
    }
  });
  const departments = entries
    .filter((d): d is ManifestDepartment => d !== null)
    .sort((a, b) => (a.code < b.code ? -1 : 1));
  if (departments.length === 0) {
    throw new Error(
      `${termId}: no department could be crawled; left the manifest alone`,
    );
  }
  result.departments += departments.length;

  const all = await writeTermFile(
    store,
    termId,
    departments,
    crawled,
    previous,
  );
  const at = now.toISOString();
  const manifest = await updatePointer(
    store,
    manifestKey(termId),
    ManifestSchema,
    (current) => ({
      schemaVersion: SCHEMA_VERSIONS.catalog,
      termId,
      generatedAt: at,
      catalogCrawledAt: at,
      departments: withSeatsAsOf(departments, current),
      all: { hash: all },
      seats: current?.seats ?? null,
      changes: current?.changes ?? null,
    }),
    { version: SCHEMA_VERSIONS.catalog },
  );
  if (manifest)
    result.deleted += await collectGarbage(store, termId, manifest, now, log);
}

/**
 * Every department in one file, for a browser's first load of the term
 * (~/core/catalog/term-file). One the crawl kept rather than read comes from
 * its published file.
 */
async function writeTermFile(
  store: BlobStore,
  termId: string,
  departments: readonly ManifestDepartment[],
  crawled: ReadonlyMap<string, string>,
  previous: Manifest | null,
): Promise<string> {
  const files = await mapLimit(departments, MAX_CONCURRENCY, async (d) => {
    let json = crawled.get(d.code);
    if (json === undefined) {
      const bytes = await store.get(deptChunkKey(termId, d.code, d.hash));
      // Left out of this file, a department is still read from its own.
      if (!bytes) return null;
      json = new TextDecoder().decode(bytes);
    }
    return { code: d.code, hash: d.hash, json };
  });
  const bytes = new TextEncoder().encode(
    termFileText(
      termId,
      files.filter((f) => f !== null),
    ),
  );
  const hash = await contentHash(bytes);
  if (hash !== previous?.all?.hash)
    await store.put(termFileKey(termId, hash), bytes, {
      contentType: JSON_TYPE,
    });
  return hash;
}

async function crawlDepartment(
  options: CatalogOptions,
  termId: string,
  dept: { code: string; name: string },
  prior: ManifestDepartment | null,
  result: CatalogResult,
  rooms: BuildingRooms["codes"],
  { lastReadAt }: { lastReadAt: string | null },
  onChunk: (chunk: DeptChunk) => void,
): Promise<ManifestDepartment | null> {
  const { http, store, now } = options;
  const page = await fetchDepartmentPage(http, termId, dept.code);
  assertNoSharpDrop({
    what: "courses",
    before: prior?.courseCount ?? 0,
    after: page.courses.length,
    lastReadAt,
    now,
  });
  if (page.courses.length === 0) return null;
  const withSections = sectionCourseIds(dept.code, page);
  const sections: RawCourseSections[] = [];
  if (withSections.length > 0) {
    await fetchSections(http, termId, withSections, (c) => sections.push(c));
  }
  const built = buildDeptChunk(termId, dept.code, page, sections);
  assertNoSharpDrop({
    what: "sections",
    before: prior?.sectionCount ?? 0,
    after: built.chunk.courses.reduce((n, c) => n + c.sections.length, 0),
    lastReadAt,
    now,
  });
  const { hash, written } = await writeHashed(
    store,
    DeptChunkSchema,
    built.chunk,
    (h) => deptChunkKey(termId, dept.code, h),
    `${termId} ${dept.code}`,
    prior?.hash ?? null,
  );
  if (written) result.written++;
  else result.unchanged++;
  onChunk(built.chunk);

  let sectionCount = 0;
  const seenAt = now.toISOString();
  for (const course of built.chunk.courses) {
    sectionCount += course.sections.length;
    for (const section of course.sections) {
      for (const m of section.meetings) {
        if (m.building)
          noteRoom(rooms, m.building, { room: m.room, lastSeen: seenAt });
      }
    }
  }
  result.courses += built.chunk.courses.length;
  result.sections += sectionCount;
  return {
    code: dept.code,
    name: page.deptName ?? dept.name ?? dept.code,
    hash,
    courseCount: built.chunk.courses.length,
    sectionCount,
  };
}

/** Keeps the seats job's marker on departments whose counts it couldn't refresh. */
function withSeatsAsOf(
  departments: readonly ManifestDepartment[],
  current: Manifest | null,
): ManifestDepartment[] {
  const marked = new Map(
    (current?.departments ?? []).flatMap((d) =>
      d.seatsAsOf ? [[d.code, d.seatsAsOf] as const] : [],
    ),
  );
  return departments.map((d) => {
    const { seatsAsOf: _, ...rest } = d;
    const seatsAsOf = marked.get(d.code);
    return seatsAsOf ? { ...rest, seatsAsOf } : rest;
  });
}

/**
 * Deletes hashed files under the term that no manifest references and that
 * have been orphaned for over 24 h (DATA.md §2.4). Orphan times live in
 * `_jobs/` because BlobStore doesn't expose upload times.
 */
async function collectGarbage(
  store: BlobStore,
  termId: string,
  manifest: Manifest,
  now: Date,
  log: Logger,
): Promise<number> {
  const referenced = new Set<string>([
    ...manifest.departments.map((d) => deptChunkKey(termId, d.code, d.hash)),
  ]);
  if (manifest.all) referenced.add(termFileKey(termId, manifest.all.hash));
  if (manifest.seats) referenced.add(seatsKey(termId, manifest.seats.hash));
  if (manifest.changes)
    referenced.add(changesKey(termId, manifest.changes.hash));

  const previous = await readJsonOrNull(
    store,
    orphansKey(termId),
    OrphansSchema,
    log,
  );
  const { deleted, firstSeen } = await deleteOrphans(
    store,
    `catalog/${termId}/`,
    referenced,
    previous?.firstSeen ?? {},
    now,
  );
  await writeJson(store, orphansKey(termId), { firstSeen });
  return deleted;
}
