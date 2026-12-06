import type { DeptChunk, Manifest, SeatsFile } from "~/core/schema";
import { parseSeatsStamp } from "~/ingest/time";
import {
  compareDepartment,
  type DriftField,
  type Mismatch,
  SECTION_FIELDS,
} from "./compare";
import type { RunReport, TermReport } from "./metrics";
import { rotatingSample } from "./sample";
import { COURSE_CODE, type PoliteFetcher, terpsicle, testudo } from "./source";

// One drift-check run (docs/ACCURACY.md): Testudo's term list against
// terms.json, then per term a rotating sample of departments, every course
// and section in them, field by field. A section difference gets one
// re-check after terpsicle.com's next seats refresh: if both sides agree
// then, it was timing (Testudo moved first), never a mismatch.

export interface DriftOptions {
  fetcher: PoliteFetcher;
  origin: string;
  now: () => Date;
  sleep: (ms: number) => Promise<void>;
  /** How often runs happen; sets each run's share of departments. */
  intervalMinutes: number;
  /** Only these terms (default: every term Testudo lists). */
  terms?: readonly string[];
  /** Only these departments (default: the rotating sample). */
  depts?: readonly string[];
  /** How long to wait for terpsicle.com's next refresh before a re-check. */
  recheckMinutes: number;
}

export interface MismatchLine extends Mismatch {
  /** When Testudo was read. */
  seenAt: string;
  testudoStamp: string | null;
  catalogCrawledAt: string | null;
  seatsFetchedAt: string | null;
}

export interface DriftResult {
  report: RunReport;
  mismatches: MismatchLine[];
}

export class DriftCannotRun extends Error {}

interface DeptRead {
  term: string;
  dept: string;
  readAt: Date;
  stamp: string;
  testudo: Awaited<ReturnType<typeof testudo.department>>;
  manifest: Manifest;
  chunk: DeptChunk | null;
  seats: SeatsFile | null;
}

function emptyTerm(term: string): TermReport {
  return {
    term,
    departments: 0,
    courses: 0,
    sections: 0,
    errors: 0,
    mismatches: {},
    timing: {},
    catalogAgeSeconds: null,
    seatsAgeSeconds: null,
    seatsLagSeconds: null,
  };
}

const bump = (counts: Partial<Record<string, number>>, field: string) => {
  counts[field] = (counts[field] ?? 0) + 1;
};

export async function runDriftCheck(o: DriftOptions): Promise<DriftResult> {
  const started = o.now();
  const f = o.fetcher;
  let testudoTerms: { id: string; name: string }[];
  let published: Awaited<ReturnType<typeof terpsicle.terms>>;
  try {
    [testudoTerms, published] = await Promise.all([
      testudo.terms(f),
      terpsicle.terms(f, o.origin),
    ]);
  } catch (error) {
    throw new DriftCannotRun(`Couldn't read the term lists: ${String(error)}`);
  }
  if (testudoTerms.length === 0)
    throw new DriftCannotRun("Testudo's term dropdown listed no terms");

  const mismatches: MismatchLine[] = [];
  const reports = new Map<string, TermReport>();
  const report = (term: string) => {
    let r = reports.get(term);
    if (!r) {
      r = emptyTerm(term);
      reports.set(term, r);
    }
    return r;
  };
  const record = (m: Mismatch, read: Partial<DeptRead>) => {
    bump(report(m.term).mismatches, m.field);
    mismatches.push({
      ...m,
      seenAt: (read.readAt ?? o.now()).toISOString(),
      testudoStamp: read.stamp || null,
      catalogCrawledAt: read.manifest?.catalogCrawledAt ?? null,
      seatsFetchedAt: read.manifest?.seats?.fetchedAt ?? null,
    });
  };

  // Terms: Testudo's dropdown is what's active.
  const active = new Set(
    published.terms.filter((t) => t.status === "active").map((t) => t.id),
  );
  const listed = testudoTerms
    .map((t) => t.id)
    .filter((id) => /^\d{6}$/.test(id));
  for (const id of listed) {
    if (!active.has(id))
      record(
        {
          term: id,
          dept: "",
          course: "",
          section: "",
          field: "term" as DriftField,
          terpsicle: "(none)",
          testudo: "listed",
        },
        {},
      );
  }
  for (const id of active) {
    if (!listed.includes(id))
      record(
        {
          term: id,
          dept: "",
          course: "",
          section: "",
          field: "term" as DriftField,
          terpsicle: "listed",
          testudo: "(none)",
        },
        {},
      );
  }

  const terms = listed.filter(
    (id) => active.has(id) && (!o.terms || o.terms.includes(id)),
  );
  const reads: DeptRead[] = [];
  let anyRead = false;
  for (const term of terms) {
    const r = report(term);
    let manifest: Manifest;
    let depts: string[];
    let seats: SeatsFile | null;
    try {
      [manifest, depts] = await Promise.all([
        terpsicle.manifest(f, o.origin, term),
        testudo.departments(f, term),
      ]);
      seats = await seatsOf(f, o.origin, term, manifest);
    } catch (error) {
      r.errors++;
      process.stderr.write(`${term}: ${String(error)}\n`);
      continue;
    }
    const published = new Set(manifest.departments.map((d) => d.code));
    const onTestudo = new Set(depts);
    for (const code of published) {
      if (!onTestudo.has(code))
        record(
          {
            term,
            dept: code,
            course: "",
            section: "",
            field: "department" as DriftField,
            terpsicle: "listed",
            testudo: "(none)",
          },
          { manifest },
        );
    }
    const sample = o.depts
      ? depts.filter((d) => o.depts?.includes(d))
      : rotatingSample(depts, started, o.intervalMinutes);
    for (const dept of sample) {
      try {
        const read = await readDept(f, o, term, dept, manifest, seats, o.now);
        if (read.manifest !== manifest) {
          manifest = read.manifest;
          seats = read.seats;
        }
        anyRead = true;
        const entry = manifest.departments.find((d) => d.code === dept);
        if (
          !entry &&
          read.testudo.page.courses.some((c) => COURSE_CODE.test(c.code))
        ) {
          record(
            {
              term,
              dept,
              course: "",
              section: "",
              field: "department" as DriftField,
              terpsicle: "(none)",
              testudo: "listed",
            },
            read,
          );
        }
        reads.push(read);
      } catch (error) {
        r.errors++;
        process.stderr.write(`${term} ${dept}: ${String(error)}\n`);
      }
    }
    const at = o.now().getTime();
    const crawled = Date.parse(manifest.catalogCrawledAt ?? "");
    r.catalogAgeSeconds = Number.isFinite(crawled)
      ? Math.round((at - crawled) / 1000)
      : null;
    const fetched = Date.parse(manifest.seats?.fetchedAt ?? "");
    r.seatsAgeSeconds = Number.isFinite(fetched)
      ? Math.round((at - fetched) / 1000)
      : null;
    const stamp = reads.find((x) => x.term === term)?.stamp ?? "";
    const testudoAsOf = Date.parse(parseSeatsStamp(stamp) ?? "");
    const ourAsOf = Date.parse(manifest.seats?.asOf ?? "");
    r.seatsLagSeconds =
      Number.isFinite(testudoAsOf) && Number.isFinite(ourAsOf)
        ? Math.max(0, Math.round((testudoAsOf - ourAsOf) / 1000))
        : null;
  }
  if (terms.length > 0 && !anyRead)
    throw new DriftCannotRun("No department could be read from both sides");

  // Compare; hold section differences back for one re-check.
  const pending: { read: DeptRead; courses: Set<string> }[] = [];
  for (const read of reads) {
    const result = compare(read);
    const r = report(read.term);
    r.departments++;
    r.courses += result.courses;
    r.sections += result.sections;
    const recheck = new Set<string>();
    for (const m of result.mismatches) {
      if (SECTION_FIELDS.has(m.field)) recheck.add(m.course);
      else record(m, read);
    }
    if (recheck.size > 0) pending.push({ read, courses: recheck });
  }

  if (pending.length > 0) {
    await waitForRefresh(o, pending);
    for (const { read, courses } of pending) {
      const before = compare(read).mismatches.filter(
        (m) => SECTION_FIELDS.has(m.field) && courses.has(m.course),
      );
      let after: Mismatch[];
      let again: DeptRead = read;
      try {
        again = await rereadCourses(f, o, read, [...courses]);
        after = compare(again).mismatches.filter(
          (m) => SECTION_FIELDS.has(m.field) && courses.has(m.course),
        );
      } catch (error) {
        report(read.term).errors++;
        process.stderr.write(
          `${read.term} ${read.dept} re-check: ${String(error)}\n`,
        );
        after = before;
      }
      const key = (m: Mismatch) => `${m.course}|${m.section}|${m.field}`;
      const still = new Set(after.map(key));
      for (const m of before) {
        if (!still.has(key(m))) bump(report(m.term).timing, m.field);
      }
      for (const m of after) record(m, again);
    }
  }

  const ended = o.now();
  return {
    report: {
      up: true,
      lastSuccess: Math.round(ended.getTime() / 1000),
      durationSeconds: (ended.getTime() - started.getTime()) / 1000,
      requests: { testudo: f.stats.testudo, terpsicle: f.stats.terpsicle },
      terms: [...reports.values()].sort((a, b) => (a.term < b.term ? 1 : -1)),
    },
    mismatches,
  };
}

function compare(read: DeptRead) {
  return compareDepartment({
    term: read.term,
    dept: read.dept,
    testudoCourses: read.testudo.page.courses,
    testudoSections: read.testudo.sections,
    chunk: read.chunk,
    seats: read.seats,
  });
}

async function seatsOf(
  f: PoliteFetcher,
  origin: string,
  term: string,
  manifest: Manifest,
): Promise<SeatsFile | null> {
  return manifest.seats
    ? terpsicle.seats(f, origin, term, manifest.seats.hash)
    : null;
}

async function readDept(
  f: PoliteFetcher,
  o: DriftOptions,
  term: string,
  dept: string,
  manifest: Manifest,
  seats: SeatsFile | null,
  now: () => Date,
): Promise<DeptRead> {
  const t = await testudo.department(f, term, dept, now);
  // Terpsicle right after Testudo, so the two are as close in time as can be.
  const fresh = await terpsicle.manifest(f, o.origin, term);
  const sameSeats = fresh.seats?.hash === manifest.seats?.hash;
  const nextSeats = sameSeats ? seats : await seatsOf(f, o.origin, term, fresh);
  const entry = fresh.departments.find((d) => d.code === dept);
  const chunk = entry
    ? await terpsicle.chunk(f, o.origin, term, dept, entry.hash)
    : null;
  return {
    term,
    dept,
    readAt: t.readAt,
    stamp: t.page.seatsAsOf,
    testudo: t,
    manifest:
      sameSeats && fresh.generatedAt === manifest.generatedAt
        ? manifest
        : fresh,
    chunk,
    seats: nextSeats,
  };
}

/** Waits until terpsicle.com has refreshed seats since the earliest pending read, or the window ends. */
async function waitForRefresh(
  o: DriftOptions,
  pending: readonly { read: DeptRead }[],
): Promise<void> {
  const deadline = o.now().getTime() + o.recheckMinutes * 60_000;
  const terms = [...new Set(pending.map((p) => p.read.term))];
  // Say so: a re-check is the one part of a run that can take minutes.
  process.stderr.write(
    `Re-checking ${pending.length} department(s) in ${terms.join(", ")} after terpsicle.com's next seats refresh (waiting at most ${o.recheckMinutes} min).\n`,
  );
  const since = new Map<string, number>();
  for (const p of pending) {
    const t = p.read.readAt.getTime();
    since.set(p.read.term, Math.min(since.get(p.read.term) ?? t, t));
  }
  for (;;) {
    let done = true;
    for (const term of terms) {
      const m = await terpsicle.manifest(o.fetcher, o.origin, term);
      const fetched = Date.parse(m.seats?.fetchedAt ?? "");
      if (!(fetched > (since.get(term) ?? 0))) done = false;
    }
    if (done || o.now().getTime() >= deadline) return;
    await o.sleep(60_000);
  }
}

async function rereadCourses(
  f: PoliteFetcher,
  o: DriftOptions,
  read: DeptRead,
  courses: readonly string[],
): Promise<DeptRead> {
  const sections = await testudo.sections(f, read.term, courses);
  const readAt = o.now();
  const manifest = await terpsicle.manifest(f, o.origin, read.term);
  const entry = manifest.departments.find((d) => d.code === read.dept);
  const chunk = entry
    ? await terpsicle.chunk(f, o.origin, read.term, read.dept, entry.hash)
    : null;
  const seats = await seatsOf(f, o.origin, read.term, manifest);
  const keep = new Set(courses);
  return {
    ...read,
    readAt,
    manifest,
    chunk,
    seats,
    testudo: {
      ...read.testudo,
      readAt,
      page: {
        ...read.testudo.page,
        courses: read.testudo.page.courses.filter((c) => keep.has(c.code)),
      },
      sections,
    },
  };
}
