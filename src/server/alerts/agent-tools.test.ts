// Seat watches as an agent sets them up for a signed-in person (DATA.md
// §7.1 Agents): the same watches, limits and alerts as the app's, with an
// answer that says how the person will hear. Email goes to a mock binding.
import { env } from "cloudflare:workers";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { findTestUser } from "~/core/auth";
import { manifestKey, type SeatsFile } from "~/core/schema";
import { DEFAULT_NOTIFICATION_SETTINGS } from "~/core/schema/notifications";
import { buildMockDataFiles, fixtureTermId, mockSeats } from "~/fixtures";
import { upsertUser } from "../auth/store";
import { mcpData } from "../mcp/data";
import { ToolInputError } from "../mcp/lookup";
import { writeSettings } from "../notifications/store";
import { userDataForJob } from "../security/user-keys";
import {
  listWatchesTool,
  SEAT_WATCH_SCOPE,
  SEAT_WATCH_TOOLS,
  unwatchSection,
  watchSection,
} from "./agent-tools";
import { notifySeatChanges } from "./notify";
import type { AlertsEnv } from "./service";

const NOW = new Date("2026-10-01T15:00:00.000Z");
const SECTION = "CMSC351-0101"; // Full in the mock seats.

function setup(overrides: Partial<AlertsEnv> = {}) {
  const sent: { to: string; subject: string }[] = [];
  const testEnv = {
    ...env,
    SEAT_ALERTS_ENABLED: "true",
    EMAIL: {
      send: vi.fn(async (m: { to: string; subject: string }) => {
        sent.push(m);
        return { messageId: "m" };
      }),
    } as unknown as SendEmail,
    ...overrides,
  } as AlertsEnv;
  const events: Promise<unknown>[] = [];
  const ctx = {
    env: testEnv,
    owner: {
      userId: "tstudent",
      data: userDataForJob(testEnv),
      now: NOW,
      via: "agent" as const,
      waitUntil: (p: Promise<unknown>) => events.push(p),
    },
    data: mcpData(env.DATA),
  };
  return { ctx, sent, testEnv };
}

beforeAll(async () => {
  for (const [key, bytes] of await buildMockDataFiles())
    if (key.startsWith("catalog/")) await env.DATA.put(key, bytes);
});

beforeEach(async () => {
  await env.DB.batch(
    [
      "seat_watches",
      "seat_alert_sends",
      "notifications",
      "notification_deliveries",
      "notification_settings",
      "counters",
      "users",
    ].map((t) => env.DB.prepare(`DELETE FROM ${t}`)),
  );
  const user = findTestUser("tstudent");
  if (!user) throw new Error("no test user");
  await upsertUser(env.DB, user.identity, NOW);
});

describe("seat watches for agents", () => {
  it("watches a section for the person and says how they'll hear", async () => {
    const { ctx } = setup();
    const answer = await watchSection(ctx, {
      section: "cmsc351 0101",
      term: fixtureTermId,
    });
    expect(answer).toMatchObject({
      status: "watching",
      section: SECTION,
      term: { id: fixtureTermId },
      seatsNow: { open: 0 },
      alerts: { inbox: true, email: true },
    });
    const told = "tellThem" in answer ? answer.tellThem : "";
    expect(told).toContain(
      "Terpsicle will tell them when a seat opens in CMSC351 0101",
    );
    expect(told).toContain(
      "by email to the address on their Terpsicle account",
    );
    expect(told).toContain("It's full now.");
    // Where Settings lists them, by the name it has there.
    expect(told).toContain("Settings > Seat alerts");
    // Never the address itself.
    expect(JSON.stringify(answer)).not.toContain("@");

    // The same watch twice; the app's list sees it, sealed like any other.
    expect(
      await watchSection(ctx, { section: SECTION, term: fixtureTermId }),
    ).toMatchObject({ status: "watching", since: NOW.toISOString() });
    const listed = await listWatchesTool(ctx, {});
    expect(listed).toMatchObject({
      status: "ok",
      watches: [
        { section: SECTION, term: { id: fixtureTermId }, lastAlertAt: null },
      ],
    });
    const rows = await env.DB.prepare(
      "SELECT section_key FROM seat_watches",
    ).all<{ section_key: string }>();
    expect(rows.results).toHaveLength(1);
    expect(rows.results[0]?.section_key).toMatch(/^i1\./);
  });

  it("doesn't call a section full when its seats aren't known", async () => {
    const { ctx } = setup();
    const key = manifestKey(fixtureTermId);
    const original = await (await env.DATA.get(key))?.text();
    if (!original) throw new Error("no manifest");
    await env.DATA.put(
      key,
      JSON.stringify({ ...JSON.parse(original), seats: null }),
    );
    try {
      const answer = await watchSection(ctx, {
        section: SECTION,
        term: fixtureTermId,
      });
      expect(answer).toMatchObject({ status: "watching", seatsNow: null });
      const told = "tellThem" in answer ? answer.tellThem : "";
      expect(told).not.toContain("full now");
      expect(told).toContain("Its seats aren't known right now.");
    } finally {
      await env.DATA.put(key, original);
    }
  });

  it("alerts the person like any watch when the section reopens", async () => {
    const { ctx, sent, testEnv } = setup();
    await watchSection(ctx, { section: SECTION, term: fixtureTermId });
    const after: SeatsFile = {
      ...mockSeats,
      asOf: "2026-10-01T15:05:00.000Z",
      seats: { ...mockSeats.seats, [SECTION]: [2, 120, 0, null] },
    };
    await notifySeatChanges(testEnv, mockSeats, after, { now: NOW });
    expect(sent.map((m) => m.to)).toEqual(["tstudent@terpmail.umd.edu"]);
  });

  it("follows the person's settings in what it says", async () => {
    const { ctx } = setup();
    await writeSettings(
      env.DB,
      "tstudent",
      {
        ...DEFAULT_NOTIFICATION_SETTINGS,
        seatOpen: { push: true, email: false },
      },
      NOW,
    );
    const answer = await watchSection(ctx, {
      section: SECTION,
      term: fixtureTermId,
    });
    expect(answer).toMatchObject({ alerts: { email: false, push: true } });
    const told = "tellThem" in answer ? answer.tellThem : "";
    expect(told).toContain("as a push");
    expect(told).not.toContain("by email");
  });

  it("names a bad section or term, and stops a watch", async () => {
    const { ctx } = setup();
    await expect(
      watchSection(ctx, { section: "CMSC351-9999", term: fixtureTermId }),
    ).rejects.toBeInstanceOf(ToolInputError);
    await expect(
      watchSection(ctx, { section: "not a section", term: fixtureTermId }),
    ).rejects.toBeInstanceOf(ToolInputError);
    await expect(
      watchSection(ctx, { section: SECTION, term: "Fall 1999" }),
    ).rejects.toBeInstanceOf(ToolInputError);

    await watchSection(ctx, { section: SECTION, term: fixtureTermId });
    expect(
      await unwatchSection(ctx, { section: SECTION, term: fixtureTermId }),
    ).toMatchObject({ status: "stopped", section: SECTION });
    expect(await listWatchesTool(ctx, {})).toMatchObject({ watches: [] });
  });

  it("sets nothing up while alerts are off", async () => {
    const { ctx } = setup({ SEAT_ALERTS_ENABLED: "false" });
    expect(
      await watchSection(ctx, { section: SECTION, term: fixtureTermId }),
    ).toMatchObject({ status: "unavailable" });
    expect(await listWatchesTool(ctx, {})).toMatchObject({
      status: "unavailable",
    });
  });

  it("are three tools under the alerts scope, only the stop destructive", () => {
    expect(SEAT_WATCH_TOOLS.map((t) => t.name)).toEqual([
      "umd_watch_section",
      "umd_unwatch_section",
      "umd_list_watches",
    ]);
    for (const tool of SEAT_WATCH_TOOLS)
      expect(tool.scope).toBe(SEAT_WATCH_SCOPE);
    expect(
      SEAT_WATCH_TOOLS.filter(
        (t) =>
          "destructiveHint" in t.annotations && t.annotations.destructiveHint,
      ).map((t) => t.name),
    ).toEqual(["umd_unwatch_section"]);
  });
});
