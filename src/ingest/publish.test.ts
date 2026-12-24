import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createMemoryBlobStore } from "./blob-store";
import { contentHash } from "./hash";
import { createHttpClient, HttpError, mapLimit, OutOfTimeError } from "./http";
import { ManifestConflictError, updatePointer, writeHashed } from "./publish";
import { parseClock, parseLongDate, parseSeatsStamp } from "./time";

const Counter = z.object({ n: z.number().int() });

describe("writeHashed", () => {
  it("writes under the content hash, and skips when the hash is unchanged", async () => {
    const store = createMemoryBlobStore();
    const first = await writeHashed(
      store,
      Counter,
      { n: 1 },
      (h) => `c.${h}.json`,
      "counter",
    );
    expect(first.written).toBe(true);
    expect(first.hash).toBe(await contentHash('{"n":1}'));
    const again = await writeHashed(
      store,
      Counter,
      { n: 1 },
      (h) => `c.${h}.json`,
      "counter",
      first.hash,
    );
    expect(again.written).toBe(false);
    expect(store.writes).toEqual([first.key]);
  });

  it("refuses invalid data with where it's wrong", async () => {
    const store = createMemoryBlobStore();
    await expect(
      writeHashed(store, Counter, { n: 1.5 }, (h) => `c.${h}.json`, "counter"),
    ).rejects.toThrow(/counter doesn't match its schema at n/);
    expect(store.writes).toEqual([]);
  });
});

describe("updatePointer", () => {
  it("retries when another writer got in first", async () => {
    const store = createMemoryBlobStore({ "m.json": '{"n":1}' });
    let calls = 0;
    const result = await updatePointer(store, "m.json", Counter, (current) => {
      calls++;
      // Simulate the other job writing between our read and our write, once.
      if (calls === 1) void store.put("m.json", '{"n":10}');
      return { n: (current?.n ?? 0) + 1 };
    });
    expect(calls).toBe(2);
    expect(result).toEqual({ n: 11 });
  });

  it("gives up after five conflicts", async () => {
    const store = createMemoryBlobStore({ "m.json": '{"n":1}' });
    await expect(
      updatePointer(store, "m.json", Counter, (current) => {
        void store.put("m.json", '{"n":0}');
        return { n: (current?.n ?? 0) + 1 };
      }),
    ).rejects.toBeInstanceOf(ManifestConflictError);
  });

  it("never writes a value that fails its schema", async () => {
    const store = createMemoryBlobStore();
    await expect(
      updatePointer(store, "m.json", Counter, () => ({ n: -0.5 })),
    ).rejects.toThrow(/Refusing to write m.json/);
    expect(await store.get("m.json")).toBeNull();
  });

  const V2 = z.object({ schemaVersion: z.literal(2), total: z.number() });
  const update = (store: ReturnType<typeof createMemoryBlobStore>) => {
    const seen: unknown[] = [];
    return updatePointer(
      store,
      "m.json",
      V2,
      (current) => {
        seen.push(current);
        return { schemaVersion: 2 as const, total: 1 };
      },
      { version: 2 },
    ).then((value) => ({ value, seen }));
  };

  it("replaces a file of another schema version, reading it as missing", async () => {
    const store = createMemoryBlobStore({ "m.json": '{"schemaVersion":1}' });
    expect(await update(store)).toEqual({
      value: { schemaVersion: 2, total: 1 },
      seen: [null],
    });
  });

  it("still refuses to replace a file of this version that doesn't match", async () => {
    const store = createMemoryBlobStore({ "m.json": '{"schemaVersion":2}' });
    await expect(update(store)).rejects.toThrow(/m.json doesn't match/);
  });
});

describe("http client", () => {
  it("sends our User-Agent and retries 5xx with backoff", async () => {
    const sleep = vi.fn(async () => {});
    const fetch = vi
      .fn<
        (input: string | URL | Request, init?: RequestInit) => Promise<Response>
      >()
      .mockResolvedValueOnce(new Response("busy", { status: 503 }))
      .mockResolvedValueOnce(new Response("ok"));
    const http = createHttpClient({ fetch, sleep });
    expect(await http.text("https://example.test/a")).toBe("ok");
    expect(
      new Headers(fetch.mock.calls[0]?.[1]?.headers).get("User-Agent"),
    ).toBe("Terpsicle/2 (+https://terpsicle.com)");
    expect(sleep).toHaveBeenCalledWith(500);
    expect(http.stats).toEqual({ requests: 2, retries: 1 });
  });

  it("stops every request to a host that says 429, for as long as it asks", async () => {
    vi.useFakeTimers();
    try {
      const at: [string, number][] = [];
      let busy = true;
      const start = Date.now();
      const http = createHttpClient({
        fetch: async (input) => {
          const url = new URL(String(input));
          at.push([url.host + url.pathname, Date.now() - start]);
          if (busy && url.host === "busy.test") {
            busy = false;
            return new Response("error code: 1015", {
              status: 429,
              headers: { "Retry-After": "30" },
            });
          }
          return new Response("ok");
        },
      });
      const first = http.text("https://busy.test/a");
      await vi.advanceTimersByTimeAsync(100);
      const rest = [
        http.text("https://busy.test/b"),
        http.text("https://other.test/c"),
      ];
      await vi.advanceTimersByTimeAsync(40_000);
      expect(await Promise.all([first, ...rest])).toEqual(["ok", "ok", "ok"]);
      expect(at[0]).toEqual(["busy.test/a", 0]);
      expect(at[1]).toEqual(["other.test/c", 100]);
      for (const [, ms] of at.slice(2))
        expect(ms).toBeGreaterThanOrEqual(30_000);
      expect(at).toHaveLength(4);
    } finally {
      vi.useRealTimers();
    }
  });

  it("waits on when another request is told to wait longer", async () => {
    vi.useFakeTimers();
    try {
      const start = Date.now();
      const asked: number[] = [];
      const answers = [
        { after: "10", takes: 0 },
        { after: "60", takes: 1_000 },
      ];
      const http = createHttpClient({
        fetch: async () => {
          asked.push(Date.now() - start);
          const next = answers.shift();
          if (!next) return new Response("ok");
          await new Promise((resolve) => setTimeout(resolve, next.takes));
          return new Response("", {
            status: 429,
            headers: { "Retry-After": next.after },
          });
        },
        // A job's client.
        budgetMs: 600_000,
      });
      const both = [
        http.text("https://busy.test/a"),
        http.text("https://busy.test/b"),
      ];
      await vi.advanceTimersByTimeAsync(70_000);
      expect(await Promise.all(both)).toEqual(["ok", "ok"]);
      expect(asked.slice(0, 2)).toEqual([0, 0]);
      for (const ms of asked.slice(2))
        expect(ms).toBeGreaterThanOrEqual(61_000);
    } finally {
      vi.useRealTimers();
    }
  });

  it("gives up at once when a 429's wait would outlast the job", async () => {
    const http = createHttpClient({
      fetch: async () =>
        new Response("", { status: 429, headers: { "Retry-After": "3600" } }),
      budgetMs: 420_000,
      sleep: async () => {},
    });
    await expect(http.text("https://busy.test/a")).rejects.toBeInstanceOf(
      OutOfTimeError,
    );
    await expect(http.text("https://busy.test/b")).rejects.toBeInstanceOf(
      OutOfTimeError,
    );
    expect(http.stats.requests).toBe(1);
  });

  it("doesn't retry a 404 and says which URL failed", async () => {
    const fetch = vi.fn(async () => new Response("nope", { status: 404 }));
    const http = createHttpClient({ fetch, sleep: async () => {} });
    const error = await http
      .text("https://example.test/b")
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HttpError);
    expect(String(error)).toContain(
      "https://example.test/b failed with HTTP 404",
    );
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("gives up on a request that never answers, and tries again", async () => {
    let calls = 0;
    const http = createHttpClient({
      fetch: (_, init) =>
        ++calls === 1
          ? new Promise((_, reject) => {
              init?.signal?.addEventListener("abort", () =>
                reject(init.signal?.reason),
              );
            })
          : Promise.resolve(new Response("ok")),
      sleep: async () => {},
      timeoutMs: 20,
    });
    expect(await http.text("https://example.test/slow")).toBe("ok");
    expect(http.stats).toEqual({ requests: 2, retries: 1 });
  }, 2000);

  it("stops asking once the job's time for requests is up", async () => {
    let calls = 0;
    const http = createHttpClient({
      fetch: (_, init) => {
        calls++;
        return new Promise((_, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(init.signal?.reason),
          );
        });
      },
      sleep: async () => {},
      attempts: 1000,
      timeoutMs: 20,
      budgetMs: 70,
    });
    await expect(http.text("https://example.test/slow")).rejects.toThrow(
      /slow given up: the job's time for requests ran out/,
    );
    const asked = calls;
    expect(asked).toBeGreaterThan(1);
    await expect(http.text("https://example.test/next")).rejects.toThrow(
      /ran out/,
    );
    expect(calls).toBe(asked);
  }, 2000);

  it("asks again when the connection drops partway through the body", async () => {
    let calls = 0;
    const http = createHttpClient({
      fetch: async () => {
        if (++calls > 1) return new Response('{"n":1}');
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new TextEncoder().encode('{"n"'));
            controller.error(new Error("connection reset"));
          },
        });
        return new Response(body);
      },
      sleep: async () => {},
    });
    expect(await http.json("https://example.test/c")).toEqual({ n: 1 });
  });

  it("caps concurrency and keeps result order", async () => {
    let inFlight = 0;
    let peak = 0;
    const out = await mapLimit([5, 1, 4, 2, 3], 2, async (n) => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, n));
      inFlight--;
      return n * 10;
    });
    expect(out).toEqual([50, 10, 40, 20, 30]);
    expect(peak).toBe(2);
  });
});

describe("time", () => {
  it("reads Testudo's seats stamp as Eastern time", () => {
    expect(parseSeatsStamp("09/24/2026 at 10:30 PM")).toBe(
      "2026-09-25T02:30:00.000Z",
    );
    expect(parseSeatsStamp("01/15/2027 at 9:05 AM")).toBe(
      "2027-01-15T14:05:00.000Z",
    );
    expect(parseSeatsStamp("12/01/2026 at 12:00 AM")).toBe(
      "2026-12-01T05:00:00.000Z",
    );
    expect(parseSeatsStamp("sometime")).toBeNull();
  });

  it("reads clock times and long dates", () => {
    expect(parseClock("12:00pm")).toBe(720);
    expect(parseClock("12:30am")).toBe(30);
    expect(parseClock("6:30am")).toBe(390);
    expect(parseClock("TBA")).toBeNull();
    expect(parseLongDate("March 1, 2027")).toBe("2027-03-01");
    expect(parseLongDate("Smarch 1, 2027")).toBeNull();
  });
});
