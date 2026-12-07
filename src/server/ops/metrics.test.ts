// The ops metrics endpoint: off without its token, bearer-only, aggregates
// only (DATA.md §7.1 Monitoring).
import { env } from "cloudflare:workers";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { findTestUser } from "~/core/auth";
import { buildMockDataFiles, fixtureTermId } from "~/fixtures";
import { type ApiEnv, handleApi } from "../api/router";
import { upsertUser } from "../auth/store";

const TOKEN = "t".repeat(40);
const NOW = new Date("2026-10-01T15:00:00.000Z");

const scrape = (testEnv: ApiEnv, init: RequestInit = {}) =>
  handleApi(
    new Request("https://terpsicle.com/api/ops/metrics", init),
    testEnv,
    { waitUntil: () => {} },
    NOW,
  );
const withToken = (token?: string) =>
  ({ ...env, OPS_METRICS_TOKEN: token }) as ApiEnv;

beforeAll(async () => {
  for (const [key, bytes] of await buildMockDataFiles())
    if (key.startsWith("catalog/")) await env.DATA.put(key, bytes);
});

beforeEach(async () => {
  await env.DB.batch(
    ["seat_alert_sends", "seat_watches", "users"].map((t) =>
      env.DB.prepare(`DELETE FROM ${t}`),
    ),
  );
});

describe("ops metrics", () => {
  it("doesn't exist without a long enough token", async () => {
    expect((await scrape(withToken())).status).toBe(404);
    expect((await scrape(withToken("short"))).status).toBe(404);
  });

  it("needs the bearer token, by GET", async () => {
    const on = withToken(TOKEN);
    expect((await scrape(on)).status).toBe(401);
    expect(
      (await scrape(on, { headers: { Authorization: `Bearer ${TOKEN}x` } }))
        .status,
    ).toBe(401);
    expect(
      (
        await scrape(on, {
          method: "POST",
          headers: { Authorization: `Bearer ${TOKEN}` },
        })
      ).status,
    ).toBe(405);
  });

  it("reports delivery counts and ages, and nothing about anyone", async () => {
    const user = findTestUser("tstudent");
    if (!user) throw new Error("no test user");
    await upsertUser(env.DB, user.identity, NOW);
    const rows: [string, string, string][] = [
      ["sent", "2026-10-01T14:00:00.000Z", "a"],
      ["sent", "2026-10-01T14:10:00.000Z", "b"],
      ["retry", "2026-10-01T14:30:00.000Z", "c"],
      ["dead", "2026-10-01T13:00:00.000Z", "d"],
      ["sent", "2026-09-20T13:00:00.000Z", "old"],
    ];
    for (const [status, at, key] of rows)
      await env.DB.prepare(
        `INSERT INTO seat_alert_sends (user_id, term_id, section_key, channel, dedupe_key, status, sent_at)
         VALUES ('tstudent', ?1, 'i1.secret-index', 'email', ?2, ?3, ?4)`,
      )
        .bind(fixtureTermId, key, status, at)
        .run();
    const response = await scrape(
      { ...withToken(TOKEN), SEAT_ALERTS_ENABLED: "true" } as ApiEnv,
      { headers: { Authorization: `Bearer ${TOKEN}` } },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const text = await response.text();
    expect(text).toContain('terpsicle_seat_alerts_24h{status="sent"} 2');
    expect(text).toContain('terpsicle_seat_alerts_24h{status="retry"} 1');
    expect(text).toContain('terpsicle_seat_alerts_24h{status="dead"} 1');
    expect(text).toContain("terpsicle_seat_alerts_waiting 1");
    expect(text).toContain("terpsicle_seat_alerts_oldest_waiting_seconds 1800");
    expect(text).toContain("terpsicle_seat_watches 0");
    expect(text).toMatch(
      new RegExp(
        `terpsicle_seats_fetched_age_seconds\\{term="${fixtureTermId}"\\} \\d+`,
      ),
    );
    expect(text).not.toContain("tstudent");
    expect(text).not.toContain("i1.");
  });
});
