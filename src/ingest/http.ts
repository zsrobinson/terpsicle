// Polite HTTP for every source: a descriptive User-Agent, gzip, retries with
// backoff on network errors and 429/5xx, and a concurrency cap (RESEARCH.md §5).
// A 429 stops every request to that host for as long as it asks.

/** Identifies us to every source. Never add personal contact details. */
export const USER_AGENT = "Terpsicle/2 (+https://terpsicle.com)";

/** Crawls never run more than this many requests at once. */
export const MAX_CONCURRENCY = 4;

export type Fetch = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

export interface HttpOptions {
  fetch: Fetch;
  /** Attempts per request, including the first. */
  attempts?: number;
  /** Base backoff; doubles per retry. */
  backoffMs?: number;
  /**
   * How long one attempt may take, its body included. A connection that
   * stalls would otherwise hold the job until Cloudflare kills it, reported
   * nowhere.
   */
  timeoutMs?: number;
  /**
   * How long all of the client's requests may take together, from when it's
   * made; after that they fail at once. Default: no limit (scripts).
   */
  budgetMs?: number;
  /** Injectable so tests don't wait. */
  sleep?: (ms: number) => Promise<void>;
}

export class HttpError extends Error {
  constructor(
    readonly url: string,
    readonly status: number,
    /** The start of the response body, for telling one 400 from another. */
    readonly detail: string,
  ) {
    super(
      `GET ${url} failed with HTTP ${status}${detail ? `: ${detail}` : ""}`,
    );
    this.name = "HttpError";
  }
}

/** The job's time for requests ran out: nothing more can be asked this run. */
export class OutOfTimeError extends Error {
  constructor(url: string, lastError: unknown) {
    super(
      `GET ${url} given up: the job's time for requests ran out${lastError ? ` (${describe(lastError)})` : ""}`,
    );
    this.name = "OutOfTimeError";
  }
}

/**
 * How long a 429 stops every request to its host when it doesn't say
 * (`Retry-After`), doubling per try; and the longest a client with no
 * `budgetMs` waits (one with a budget gives up when the wait outlasts it).
 */
const TOO_MANY_MS = 10_000;
const TOO_MANY_MAX_MS = 120_000;

/** `Retry-After` in ms: seconds, or a date. Null when absent or unreadable. */
function retryAfterMs(response: Response): number | null {
  const header = response.headers.get("Retry-After")?.trim();
  if (!header) return null;
  const ms = /^\d+$/.test(header)
    ? Number(header) * 1000
    : Date.parse(header) - Date.now();
  return Number.isNaN(ms) ? null : Math.max(0, ms);
}

const RETRYABLE = new Set([408, 425, 429, 500, 502, 503, 504, 520, 522, 524]);

export interface HttpClient {
  /** A successful response (2xx), after retries. Throws `HttpError` otherwise. */
  get(url: string, init?: RequestInit): Promise<Response>;
  text(url: string, init?: RequestInit): Promise<string>;
  json(url: string, init?: RequestInit): Promise<unknown>;
  /** Requests made, including retries. */
  readonly stats: { requests: number; retries: number };
}

export function createHttpClient(options: HttpOptions): HttpClient {
  const {
    fetch,
    attempts = 4,
    backoffMs = 500,
    timeoutMs = 120_000,
    budgetMs,
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  } = options;
  const stats = { requests: 0, retries: 0 };
  const deadline = budgetMs === undefined ? null : Date.now() + budgetMs;
  /** Hosts that said "too many requests", and when to ask them again. */
  const pausedUntil = new Map<string, number>();

  /** `read` is part of the attempt: a body that breaks off is asked for again. */
  async function attemptAll<T>(
    url: string,
    init: RequestInit,
    read: (response: Response) => T | Promise<T>,
  ): Promise<T> {
    const headers = new Headers(init.headers);
    headers.set("User-Agent", USER_AGENT);
    if (!headers.has("Accept-Encoding")) headers.set("Accept-Encoding", "gzip");
    const { host } = new URL(url);
    let lastError: unknown;
    for (let attempt = 0; attempt < attempts; attempt++) {
      if (attempt > 0) {
        stats.retries++;
        await sleep(backoffMs * 2 ** (attempt - 1));
      }
      // Another request's 429 can move it on while this one sleeps.
      let waitedFor = 0;
      for (;;) {
        const until = pausedUntil.get(host) ?? 0;
        if (until <= Math.max(waitedFor, Date.now())) break;
        // Waiting past the deadline would only hold the job up.
        if (deadline !== null && until >= deadline)
          throw new OutOfTimeError(url, lastError);
        waitedFor = until;
        await sleep(until - Date.now());
      }
      const left = deadline === null ? timeoutMs : deadline - Date.now();
      if (left <= 0) throw new OutOfTimeError(url, lastError);
      stats.requests++;
      let response: Response;
      try {
        response = await fetch(url, {
          ...init,
          headers,
          signal: AbortSignal.timeout(Math.min(timeoutMs, left)),
        });
        if (response.ok) return await read(response);
      } catch (error) {
        lastError = error;
        continue;
      }
      const detail = (await response.text().catch(() => "")).slice(0, 200);
      lastError = new HttpError(url, response.status, detail.trim());
      if (!RETRYABLE.has(response.status)) break;
      if (response.status === 429) {
        const wait = retryAfterMs(response) ?? TOO_MANY_MS * 2 ** attempt;
        pausedUntil.set(
          host,
          Math.max(
            pausedUntil.get(host) ?? 0,
            Date.now() +
              (deadline === null ? Math.min(wait, TOO_MANY_MAX_MS) : wait),
          ),
        );
      }
    }
    if (lastError instanceof HttpError) throw lastError;
    if (deadline !== null && Date.now() >= deadline)
      throw new OutOfTimeError(url, lastError);
    throw new Error(
      `GET ${url} failed after ${attempts} attempts: ${describe(lastError)}`,
    );
  }

  const text = (url: string, init: RequestInit = {}) =>
    attemptAll(url, init, (response) => response.text());

  return {
    stats,
    get: (url, init = {}) => attemptAll(url, init, (response) => response),
    text,
    async json(url, init) {
      const body = await text(url, init);
      try {
        return JSON.parse(body);
      } catch {
        throw new Error(
          `GET ${url} returned invalid JSON: ${body.slice(0, 120)}`,
        );
      }
    },
  };
}

function describe(error: unknown): string {
  if (error instanceof Error) {
    const cause = (error as { cause?: { code?: string } }).cause?.code;
    return cause ? `${error.message} (${cause})` : error.message;
  }
  return String(error);
}

/**
 * Runs `fn` over `items` with at most `limit` in flight, in input order for
 * results. The first rejection rejects the whole run after in-flight work ends.
 */
export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  let failure: { error: unknown } | null = null;
  const worker = async () => {
    while (failure === null && next < items.length) {
      const index = next++;
      // biome-ignore lint/style/noNonNullAssertion: index < items.length was just checked.
      const item = items[index]!;
      try {
        results[index] = await fn(item, index);
      } catch (error) {
        failure ??= { error };
      }
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker),
  );
  if (failure !== null) throw (failure as { error: unknown }).error;
  return results;
}

/**
 * Feeds a response body to `write` as decoded text chunks, so parsers never
 * hold a whole page. Works with Workers and Node fetch alike.
 */
export async function streamText(
  response: Response,
  write: (chunk: string) => void,
): Promise<number> {
  if (!response.body) {
    const text = await response.text();
    write(text);
    return text.length;
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    write(value);
  }
  return length;
}
