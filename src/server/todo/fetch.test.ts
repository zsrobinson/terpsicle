// The fetcher (docs/V3.md §3.5): redirects only on ELMS, a size cap, a
// timeout, conditional GETs, and error codes instead of messages.
import { describe, expect, it } from "vitest";
import { IcsSlimmer, parseIcs } from "~/core/todo";
import { FEED_MAX_KEPT, FEED_USER_AGENT, fetchFeed } from "./fetch";
import { ELMS_FEED, FEED_URL } from "./testing";

const slim = (text: string) => {
  const slimmer = new IcsSlimmer();
  slimmer.push(text);
  return slimmer.end();
};

/** A body that arrives in pieces of `size` bytes, as a network sends it. */
function streamed(text: string, size: number): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  let at = 0;
  return new ReadableStream({
    pull(controller) {
      if (at >= bytes.length) return controller.close();
      controller.enqueue(bytes.slice(at, at + size));
      at += size;
    },
  });
}

/** A Canvas-shaped feed of `n` assignments, each with a 7 KB HTML description. */
function bigFeed(n: number): string {
  const page = `<p>${"Read the handout carefully. ".repeat(250)}</p>`;
  const fold = (line: string) => line.match(/.{1,74}/g)?.join("\r\n ") ?? line;
  const events = Array.from({ length: n }, (_, i) =>
    [
      "BEGIN:VEVENT",
      "DTSTART;VALUE=DATE;VALUE=DATE:20261015",
      fold(`DESCRIPTION:${page.replace(/<[^>]+>/g, "")}`),
      `SUMMARY:Homework ${i + 1} [CMSC216-0103: Introduction to Computer Systems]`,
      `UID:event-assignment-${5_000_000 + i}`,
      fold(`X-ALT-DESC;FMTTYPE=text/html:${page}`),
      "END:VEVENT",
    ].join("\r\n"),
  );
  return ["BEGIN:VCALENDAR", ...events, "END:VCALENDAR", ""].join("\r\n");
}

type Handler = (
  url: string,
  init: RequestInit | undefined,
) => Response | Promise<Response>;

function fake(handler: Handler) {
  const seen: { url: string; init: RequestInit | undefined }[] = [];
  // Like the Workers runtime's fetch, it refuses to run as another object's
  // method ("Illegal invocation"), which is how production broke once.
  const fetcher = async function (
    this: unknown,
    input: RequestInfo | URL,
    init?: RequestInit,
  ) {
    if (this !== undefined && this !== globalThis)
      throw new TypeError("Illegal invocation");
    const url = input instanceof Request ? input.url : String(input);
    seen.push({ url, init });
    return handler(url, init);
  } as typeof fetch;
  return { fetch: fetcher, seen };
}

const redirect = (location: string, status = 302) =>
  new Response(null, { status, headers: { Location: location } });

describe("fetchFeed", () => {
  it("gets the body, its validators and a short hash", async () => {
    const { fetch, seen } = fake(
      () =>
        new Response(ELMS_FEED, {
          headers: {
            ETag: '"abc"',
            "Last-Modified": "Sat, 26 Sep 2026 12:00:00 GMT",
          },
        }),
    );
    const result = await fetchFeed(FEED_URL, { fetch });
    expect(result).toMatchObject({
      ok: true,
      notModified: false,
      // Only the lines parseIcs reads.
      text: slim(ELMS_FEED),
      etag: '"abc"',
      lastModified: "Sat, 26 Sep 2026 12:00:00 GMT",
    });
    expect(result.ok && !result.notModified && result.hash).toMatch(
      /^[0-9a-f]{16}$/,
    );
    expect(seen[0]?.init?.redirect).toBe("manual");
  });

  it("sends validators and reads a 304", async () => {
    const { fetch, seen } = fake(() => new Response(null, { status: 304 }));
    expect(
      await fetchFeed(FEED_URL, {
        fetch,
        etag: '"abc"',
        lastModified: "Sat, 26 Sep 2026 12:00:00 GMT",
      }),
    ).toEqual({ ok: true, notModified: true });
    const headers = new Headers(seen[0]?.init?.headers);
    expect(headers.get("If-None-Match")).toBe('"abc"');
    expect(headers.get("If-Modified-Since")).toBe(
      "Sat, 26 Sep 2026 12:00:00 GMT",
    );
  });

  it("says who's asking on every hop, or ELMS's firewall refuses it", async () => {
    // A Worker's fetch sends no User-Agent, and ELMS answers that with 403.
    const { fetch, seen } = fake((url) =>
      url === FEED_URL
        ? redirect("https://umd.instructure.com/feeds/calendars/user_moved.ics")
        : new Response(ELMS_FEED),
    );
    expect((await fetchFeed(FEED_URL, { fetch })).ok).toBe(true);
    expect(seen).toHaveLength(2);
    for (const { init } of seen)
      expect(new Headers(init?.headers).get("User-Agent")).toBe(
        FEED_USER_AGENT,
      );
    expect(FEED_USER_AGENT).toMatch(
      /^Terpsicle\/\S+ \(\+https:\/\/terpsicle\.com\)$/,
    );
  });

  it("turns HTTP errors into codes", async () => {
    for (const status of [404, 410, 500, 503]) {
      const { fetch } = fake(() => new Response("nope", { status }));
      expect(await fetchFeed(FEED_URL, { fetch })).toEqual({
        ok: false,
        code: `http-${status}`,
      });
    }
  });

  it("follows up to two redirects that stay on ELMS", async () => {
    const hops = [
      "https://umd.instructure.com/feeds/calendars/user_x.ics",
      "/feeds/calendars/user_y.ics",
    ];
    const { fetch, seen } = fake(() => {
      const i = seen.length - 1;
      return i < hops.length
        ? redirect(hops[i] ?? "")
        : new Response(ELMS_FEED);
    });
    expect((await fetchFeed(FEED_URL, { fetch })).ok).toBe(true);
    expect(seen.map((s) => s.url)).toEqual([
      FEED_URL,
      "https://umd.instructure.com/feeds/calendars/user_x.ics",
      "https://umd.instructure.com/feeds/calendars/user_y.ics",
    ]);
  });

  it("refuses a third redirect, one off ELMS, or one without a Location", async () => {
    const always = fake(() => redirect("https://elms.umd.edu/next.ics", 301));
    expect(await fetchFeed(FEED_URL, { fetch: always.fetch })).toEqual({
      ok: false,
      code: "bad-redirect",
    });
    expect(always.seen).toHaveLength(3);
    for (const location of [
      "https://evil.example/feed.ics",
      "http://elms.umd.edu/feed.ics",
      "https://elms.umd.edu:8443/feed.ics",
      "https://user:pw@elms.umd.edu/feed.ics",
      "http://169.254.169.254/latest/meta-data",
    ]) {
      const { fetch, seen } = fake(() => redirect(location, 307));
      expect(await fetchFeed(FEED_URL, { fetch })).toEqual({
        ok: false,
        code: "bad-redirect",
      });
      expect(seen).toHaveLength(1);
    }
    const bare = fake(() => new Response(null, { status: 302 }));
    expect(await fetchFeed(FEED_URL, { fetch: bare.fetch })).toEqual({
      ok: false,
      code: "bad-redirect",
    });
  });

  it("reads a feed far bigger than what it keeps, in any pieces", async () => {
    // 1,500 items of 15 KB: 22 MB from ELMS, a few hundred KB kept.
    const body = bigFeed(1_500);
    expect(body.length).toBeGreaterThan(20 * 1_048_576);
    const { fetch } = fake(
      () => new Response(streamed(body, 65_521), { status: 200 }),
    );
    const result = await fetchFeed(FEED_URL, { fetch });
    if (!result.ok || result.notModified) throw new Error("not read");
    expect(result.text.length).toBeLessThan(FEED_MAX_KEPT);
    expect(result.text).not.toContain("handout");
    const parsed = parseIcs(result.text);
    expect(parsed).toMatchObject({ recognized: true, complete: true });
    expect(parsed.items).toHaveLength(1_500);
  });

  it("hashes what it keeps, so a new description alone isn't a change", async () => {
    const hashOf = async (body: string) => {
      const result = await fetchFeed(FEED_URL, {
        fetch: fake(() => new Response(body)).fetch,
      });
      return result.ok && !result.notModified ? result.hash : null;
    };
    const edited = ELMS_FEED.replace(
      "DESCRIPTION:Implement the tiny shell",
      "DESCRIPTION:Implement the small shell",
    );
    expect(edited).not.toBe(ELMS_FEED);
    expect(await hashOf(edited)).toBe(await hashOf(ELMS_FEED));
    expect(
      await hashOf(ELMS_FEED.replace("Project 2 [", "Project 2b [")),
    ).not.toBe(await hashOf(ELMS_FEED));
  });

  it("cuts off a body over the limit", async () => {
    const big = fake(() => new Response("x".repeat(2_000)));
    expect(
      await fetchFeed(FEED_URL, { fetch: big.fetch, maxBytes: 1_000 }),
    ).toEqual({
      ok: false,
      code: "too-large",
    });
    const declared = fake(
      () =>
        new Response("small", { headers: { "Content-Length": "999999999" } }),
    );
    expect(await fetchFeed(FEED_URL, { fetch: declared.fetch })).toEqual({
      ok: false,
      code: "too-large",
    });
    // More lines we'd keep than we keep, however little ELMS sent.
    const many = fake(
      () =>
        new Response(
          `BEGIN:VCALENDAR\r\n${"SUMMARY:x\r\n".repeat(2_000)}END:VCALENDAR`,
        ),
    );
    expect(
      await fetchFeed(FEED_URL, { fetch: many.fetch, maxKept: 1_000 }),
    ).toEqual({ ok: false, code: "too-large" });
  });

  it("times out, and keeps nothing of a thrown error", async () => {
    const hang = fake(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new Error(`aborted fetching ${FEED_URL}`)),
          );
        }),
    );
    expect(
      await fetchFeed(FEED_URL, { fetch: hang.fetch, timeoutMs: 20 }),
    ).toEqual({
      ok: false,
      code: "timeout",
    });
    const broken = fake(() => {
      throw new TypeError(`network connection lost: ${FEED_URL}`);
    });
    expect(await fetchFeed(FEED_URL, { fetch: broken.fetch })).toEqual({
      ok: false,
      code: "network",
    });
  });
});
