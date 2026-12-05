import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  type DeptChunk,
  DeptChunkSchema,
  deptChunkKey,
  type Manifest,
  ManifestSchema,
  manifestKey,
  type SeatsFile,
  SeatsFileSchema,
  seatsKey,
  TERMS_KEY,
  type TermsFile,
  TermsFileSchema,
} from "~/core/schema";
import {
  readDepartmentPage,
  readDepartments,
  readSectionsPage,
  readTerms,
  type TestudoCourseSections,
  type TestudoDepartmentPage,
} from "./testudo";

// Reading both sides for the drift check, politely: Testudo is UMD's server,
// so requests go one or two at a time with a pause between them, a plain
// User-Agent, and a single slow retry (docs/ACCURACY.md).

export const TESTUDO_ORIGIN = "https://app.testudo.umd.edu";
export const TERPSICLE_ORIGIN = "https://terpsicle.com";
export const DRIFT_USER_AGENT = "Mozilla/5.0 (compatible; drift-check)";
/** Testudo answers 414 past ~8 KB of request line; batches stay well under. */
const MAX_COURSE_IDS_CHARS = 2000;

export const COURSE_CODE = /^[A-Z]{4}\d{3}[A-Z]?$/;

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface PoliteFetcherOptions {
  fetch: FetchLike;
  /** Requests in flight at once, at most. */
  concurrency?: number;
  /** Pause after each request, per slot. */
  delayMs?: number;
  /** When set, Testudo's pages are saved here (audits keep the raw pages). */
  cacheDir?: string;
  /** Read saved pages back instead of fetching them again. */
  reuse?: boolean;
  sleep?: (ms: number) => Promise<void>;
}

export interface PoliteFetcher {
  text(url: string): Promise<string>;
  readonly stats: { testudo: number; terpsicle: number; cached: number };
}

export function createPoliteFetcher(
  options: PoliteFetcherOptions,
): PoliteFetcher {
  const {
    concurrency = 2,
    delayMs = 500,
    cacheDir,
    reuse = false,
    sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  } = options;
  const stats = { testudo: 0, terpsicle: 0, cached: 0 };
  let active = 0;
  const waiting: (() => void)[] = [];
  const acquire = async () => {
    if (active < concurrency) {
      active++;
      return;
    }
    await new Promise<void>((resolve) => waiting.push(resolve));
  };
  const release = () => {
    const next = waiting.shift();
    if (next) next();
    else active--;
  };

  const cachePath = (url: string) =>
    cacheDir && url.startsWith(TESTUDO_ORIGIN)
      ? path.join(
          cacheDir,
          `${createHash("sha256").update(url).digest("hex").slice(0, 24)}.html`,
        )
      : null;

  async function once(url: string): Promise<Response> {
    if (url.startsWith(TESTUDO_ORIGIN)) stats.testudo++;
    else stats.terpsicle++;
    return options.fetch(url, {
      headers: { "User-Agent": DRIFT_USER_AGENT, Accept: "text/html,*/*" },
    });
  }

  return {
    stats,
    async text(url) {
      const file = cachePath(url);
      if (file && reuse) {
        try {
          const cached = readFileSync(file, "utf8");
          stats.cached++;
          return cached;
        } catch {
          // Not saved yet.
        }
      }
      const polite = url.startsWith(TESTUDO_ORIGIN);
      if (polite) await acquire();
      try {
        let response: Response | null = null;
        let failure: unknown = null;
        // One retry, after a long pause, for a 5xx or a dropped connection.
        for (let attempt = 0; attempt < 2; attempt++) {
          if (attempt > 0) await sleep(5000);
          try {
            response = await once(url);
            failure = null;
            if (response.status < 500) break;
          } catch (error) {
            failure = error;
          }
        }
        if (!response) throw failure;
        if (!response.ok) {
          throw new Error(`GET ${url} answered HTTP ${response.status}`);
        }
        const body = await response.text();
        if (file) {
          mkdirSync(path.dirname(file), { recursive: true });
          writeFileSync(file, body);
        }
        return body;
      } finally {
        if (polite) {
          await sleep(delayMs);
          release();
        }
      }
    },
  };
}

/** Splits course codes into request-sized batches for the sections endpoint. */
export function courseBatches(codes: readonly string[]): string[][] {
  const batches: string[][] = [];
  let current: string[] = [];
  let length = 0;
  for (const code of codes) {
    if (current.length > 0 && length + code.length + 1 > MAX_COURSE_IDS_CHARS) {
      batches.push(current);
      current = [];
      length = 0;
    }
    current.push(code);
    length += code.length + 1;
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

export interface TestudoDepartment {
  page: TestudoDepartmentPage;
  sections: TestudoCourseSections[];
  /** When the department page was read. */
  readAt: Date;
}

export const testudo = {
  async terms(f: PoliteFetcher) {
    return readTerms(await f.text(`${TESTUDO_ORIGIN}/soc/`));
  },
  async departments(f: PoliteFetcher, term: string) {
    return readDepartments(await f.text(`${TESTUDO_ORIGIN}/soc/${term}`));
  },
  async department(
    f: PoliteFetcher,
    term: string,
    dept: string,
    now: () => Date,
  ): Promise<TestudoDepartment> {
    const readAt = now();
    const page = readDepartmentPage(
      await f.text(`${TESTUDO_ORIGIN}/soc/${term}/${dept}`),
    );
    // Only real course codes: Testudo sometimes lists a stray id
    // ("GEOL110`"), and asking for it fails the whole batch.
    const codes = page.courses
      .filter((c) => !c.contactDepartment && COURSE_CODE.test(c.code))
      .map((c) => c.code);
    const sections = await testudo.sections(f, term, codes);
    return { page, sections, readAt };
  },
  async sections(f: PoliteFetcher, term: string, codes: readonly string[]) {
    const sections: TestudoCourseSections[] = [];
    for (const batch of courseBatches(codes)) {
      sections.push(
        ...readSectionsPage(
          await f.text(
            `${TESTUDO_ORIGIN}/soc/${term}/sections?courseIds=${batch.join(",")}`,
          ),
        ),
      );
    }
    return sections;
  },
};

async function json<T>(
  f: PoliteFetcher,
  origin: string,
  key: string,
  schema: { parse(value: unknown): T },
): Promise<T> {
  const text = await f.text(`${origin}/data/${key}`);
  return schema.parse(JSON.parse(text));
}

export const terpsicle = {
  terms: (f: PoliteFetcher, origin: string): Promise<TermsFile> =>
    json(f, origin, TERMS_KEY, TermsFileSchema),
  manifest: (
    f: PoliteFetcher,
    origin: string,
    term: string,
  ): Promise<Manifest> => json(f, origin, manifestKey(term), ManifestSchema),
  chunk: (
    f: PoliteFetcher,
    origin: string,
    term: string,
    dept: string,
    hash: string,
  ): Promise<DeptChunk> =>
    json(f, origin, deptChunkKey(term, dept, hash), DeptChunkSchema),
  seats: (
    f: PoliteFetcher,
    origin: string,
    term: string,
    hash: string,
  ): Promise<SeatsFile> =>
    json(f, origin, seatsKey(term, hash), SeatsFileSchema),
};
