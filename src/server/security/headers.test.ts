import { INLINE_SCRIPT_HASHES } from "virtual:terpsicle/inline-script-hashes";
import { describe, expect, it } from "vitest";
import { SEARCH_INDEXING } from "~/core/seo/origin";
import {
  contentSecurityPolicy,
  cspNonce,
  withSecurityHeaders,
} from "./headers";

const directives = (policy: string) =>
  new Map(
    policy.split("; ").map((d) => {
      const [name = "", ...values] = d.split(" ");
      return [name, values] as const;
    }),
  );

describe("contentSecurityPolicy", () => {
  const options = {
    nonce: "abc123==",
    scriptHashes: ["'sha256-one='", "'sha256-two='"],
    reportOnly: true,
    secure: true,
    reportUrl: "https://terpsicle.com/api/csp-report",
  };

  it("allows scripts from our files, TanStack's by nonce and ours by hash", () => {
    const policy = directives(contentSecurityPolicy(options));
    expect(policy.get("script-src")).toEqual([
      "'self'",
      "'nonce-abc123=='",
      "'sha256-one='",
      "'sha256-two='",
    ]);
    expect(policy.get("default-src")).toEqual(["'self'"]);
  });

  it("is V2.md §12's policy, with somewhere to report", () => {
    expect(directives(contentSecurityPolicy(options))).toEqual(
      new Map([
        ["default-src", ["'self'"]],
        ["script-src", expect.any(Array)],
        ["style-src", ["'self'", "'unsafe-inline'"]],
        ["img-src", ["'self'", "data:", "blob:"]],
        ["font-src", ["'self'"]],
        [
          "connect-src",
          [
            "'self'",
            "https://terpsicle.com",
            "wss://terpsicle.com",
            "https://rabbit.zsrobinson.com",
          ],
        ],
        ["worker-src", ["'self'", "blob:"]],
        ["manifest-src", ["'self'"]],
        ["object-src", ["'none'"]],
        ["base-uri", ["'none'"]],
        ["form-action", ["'self'"]],
        ["frame-ancestors", ["'none'"]],
        ["report-uri", ["https://terpsicle.com/api/csp-report"]],
        ["report-to", ["csp"]],
      ]),
    );
  });

  it("upgrades insecure requests only once enforced, and only over HTTPS", () => {
    const enforced = directives(
      contentSecurityPolicy({ ...options, reportOnly: false }),
    );
    expect(enforced.get("upgrade-insecure-requests")).toEqual([]);
    expect(
      directives(contentSecurityPolicy(options)).has(
        "upgrade-insecure-requests",
      ),
    ).toBe(false);
    // Plain HTTP (localhost) has no https: origin to upgrade its files to.
    expect(
      directives(
        contentSecurityPolicy({ ...options, reportOnly: false, secure: false }),
      ).has("upgrade-insecure-requests"),
    ).toBe(false);
  });

  it("leaves the nonce out for pages the app didn't render", () => {
    const policy = contentSecurityPolicy({ ...options, nonce: null });
    expect(policy).not.toContain("nonce");
  });
});

describe("the inline scripts' hashes", () => {
  it("are built from src/lib/inline-scripts.ts, one per script", () => {
    expect(INLINE_SCRIPT_HASHES.length).toBeGreaterThanOrEqual(4);
    for (const hash of INLINE_SCRIPT_HASHES)
      expect(hash).toMatch(/^'sha256-[A-Za-z0-9+/]{43}='$/);
  });
});

describe("cspNonce", () => {
  it("is 128 fresh random bits each time", () => {
    const a = cspNonce();
    expect(a).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(cspNonce()).not.toBe(a);
  });
});

describe("search indexing", () => {
  const request = new Request("https://terpsicle.com/schedule");

  it("is off until the owner says the site is ready", () => {
    expect(SEARCH_INDEXING).toBe(false);
  });

  it("marks pages and other responses noindex", () => {
    const page = withSecurityHeaders(
      new Response("<!doctype html>", {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      }),
      request,
    );
    const file = withSecurityHeaders(
      new Response("User-agent: *", {
        headers: { "Content-Type": "text/plain" },
      }),
      new Request("https://terpsicle.com/robots.txt"),
    );
    expect(page.headers.get("X-Robots-Tag")).toBe("noindex");
    expect(file.headers.get("X-Robots-Tag")).toBe("noindex");
  });
});
