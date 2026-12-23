import {
  createExecutionContext,
  waitOnExecutionContext,
} from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it, vi } from "vitest";
import {
  deptChunkKey,
  manifestKey,
  type SyncPushDoc,
  TERMS_KEY,
} from "~/core/schema";
import {
  aCourse,
  aDeptChunk,
  aFourYear,
  aFourYearEntry,
  aManifest,
  anIdentity,
  aPlan,
  aSection,
  aSettingsDoc,
  aTerm,
  aTermsFile,
  aTimedMeeting,
  FIXTURE_HASH,
} from "~/fixtures";
import { startSession, toAuthUser } from "../../auth/session";
import { getUser, upsertUser } from "../../auth/store";
import { userDataForJob } from "../../security/user-keys";
import { docsForChange, pushDocs } from "../../sync/store";
import { todoEnv } from "../../todo/testing";
import { createWorker } from "../../worker";
import { clearPublishedCache, mcpData } from "../data";
import { save } from "./plan-writes";

// Plan writes from a connected app (docs/MCP.md, "Signing in"): each
// goes through sync as another device would, and a four-year write keeps
// the doc's grades without ever showing them.

const ORIGIN = "https://terpsicle.com";
const REDIRECT = "https://agent.example/callback";
const worker = createWorker({ fetch: vi.fn(async () => new Response("")) });
// Todo and Plan on, as production has them.
const testEnv = todoEnv({ PLAN_ENABLED: "true" });

async function send(url: string, init?: RequestInit) {
  const ctx = createExecutionContext();
  const response = await worker.fetch(new Request(url, init), testEnv, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

function b64url(bytes: ArrayBuffer | Uint8Array): string {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/** A person signed in, with an app allowed `scopes`; its access token. */
async function connected(id: string, scopes: string[]): Promise<string> {
  const now = new Date();
  await upsertUser(
    env.DB,
    anIdentity({
      directoryId: id,
      email: `${id}@terpmail.umd.edu`,
      sub: `sub-${id}`,
    }),
    now,
  );
  const cookie = (await startSession(env.DB, id, now)).split(";")[0] ?? "";
  const reg = await send(`${ORIGIN}/oauth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_name: "Test Agent",
      redirect_uris: [REDIRECT],
      token_endpoint_auth_method: "none",
    }),
  });
  const { client_id } = (await reg.json()) as { client_id: string };
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = b64url(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
  );
  const q = new URLSearchParams({
    response_type: "code",
    client_id,
    redirect_uri: REDIRECT,
    scope: scopes.join(" "),
    state: "s",
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  const start = await send(`${ORIGIN}/oauth/authorize?${q}`, {
    headers: { Cookie: cookie },
  });
  const handle =
    new URL(start.headers.get("Location") ?? "").searchParams.get("h") ?? "";
  const consentCookie = start.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  const form = new URLSearchParams({ handle, decision: "allow" });
  for (const s of scopes) form.append("scope", s);
  const decided = await send(`${ORIGIN}/oauth/authorize`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Origin: ORIGIN,
      Cookie: `${cookie}; ${consentCookie}`,
    },
    body: form,
  });
  const code =
    new URL(decided.headers.get("Location") ?? "").searchParams.get("code") ??
    "";
  const tokens = await send(`${ORIGIN}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: REDIRECT,
      client_id,
      code_verifier: verifier,
    }),
  });
  return ((await tokens.json()) as { access_token: string }).access_token;
}

async function rpc(token: string, name: string, args: object = {}) {
  return send(`${ORIGIN}/mcp`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": "2025-06-18",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name, arguments: args },
    }),
  });
}

async function call(token: string, name: string, args: object = {}) {
  const response = await rpc(token, name, args);
  expect(response.status).toBe(200);
  const text = await response.text();
  const data = text.split("\n").find((l) => l.startsWith("data: "));
  const body = JSON.parse(data ? data.slice(6) : text);
  const out: string = body.result.content[0].text;
  if (body.result.isError) return { error: out, value: null };
  return { error: null, value: JSON.parse(out), text: out };
}

async function seedDocs(id: string) {
  const fy = aFourYear({
    id: `fy_${id}`,
    entries: [
      aFourYearEntry({ id: "entry_one", term: "202608", code: "CMSC131" }),
    ],
    grades: { entry_one: "B+" },
  });
  const docs: SyncPushDoc[] = [
    {
      kind: "plan",
      id: `plan_${id}`,
      baseRev: 0,
      body: aPlan({ id: `plan_${id}`, courses: [] }),
    },
    {
      kind: "settings",
      id: "settings",
      baseRev: 0,
      body: aSettingsDoc({ colors: {} }),
    },
    {
      kind: "four-year",
      id: fy.id,
      baseRev: 0,
      body: fy,
    } as unknown as SyncPushDoc,
  ];
  await pushDocs(userDataForJob(env), id, docs, new Date());
}

beforeAll(async () => {
  clearPublishedCache();
  const put = (k: string, v: unknown) => env.DATA.put(k, JSON.stringify(v));
  await put(TERMS_KEY, aTermsFile({ terms: [aTerm()] }));
  await put(manifestKey("202701"), aManifest({ termId: "202701" }));
  await put(
    deptChunkKey("202701", "CMSC", FIXTURE_HASH),
    aDeptChunk({
      termId: "202701",
      courses: [
        aCourse({ sections: [aSection({ code: "0101" })] }),
        aCourse({
          code: "CMSC330",
          prerequisite: null,
          sections: [
            aSection({
              code: "0101",
              meetings: [aTimedMeeting({ start: 630, end: 680 })],
            }),
          ],
        }),
      ],
    }),
  );
});

describe("plan writes", () => {
  it("adds, registers and removes a course, saving through sync", async () => {
    const token = await connected("planner", ["read", "plans:write"]);
    await seedDocs("planner");
    const added = await call(token, "terpsicle_add_course", {
      plan_id: "plan_planner",
      course: "cmsc 330",
      section: "0101",
    });
    expect(added.error).toBeNull();
    expect(added.value.status).toBe("saved");
    expect(added.value.plan.courses).toEqual([
      { course: "CMSC330", section: "CMSC330-0101", registered: false },
    ]);
    const marked = await call(token, "terpsicle_set_registered", {
      plan_id: "plan_planner",
      section: "CMSC330-0101",
    });
    expect(marked.value.plan.courses[0].registered).toBe(true);
    // Another device would pull exactly this.
    const stored = await docsForChange(userDataForJob(env), "planner");
    expect(stored.plans[0]?.doc.registered).toEqual(["CMSC330-0101"]);
    expect(stored.settings?.doc.colors.CMSC330).toBeDefined();

    const removed = await call(token, "terpsicle_remove_course", {
      plan_id: "plan_planner",
      course: "CMSC330",
    });
    expect(removed.value.plan.courses).toEqual([]);
    const again = await call(token, "terpsicle_remove_course", {
      plan_id: "plan_planner",
      course: "CMSC330",
    });
    expect(again.value.status).toBe("unchanged");
  });

  it("takes the section however the public tools do", async () => {
    const token = await connected("spacer", ["read", "plans:write"]);
    await seedDocs("spacer");
    const added = await call(token, "terpsicle_add_course", {
      plan_id: "plan_spacer",
      course: "CMSC330",
      section: "CMSC330 0101",
    });
    expect(added.error).toBeNull();
    expect(added.value.plan.courses[0].section).toBe("CMSC330-0101");
  });

  it("says saved when the plan went in and only its color met a conflict", async () => {
    const token = await connected("colorist", ["read", "plans:write"]);
    await seedDocs("colorist");
    const data = userDataForJob(env);
    // Another device saves settings between the tool's read and its push.
    let saving = false;
    let raced = false;
    const prepare = env.DB.prepare.bind(env.DB);
    const batch = env.DB.batch.bind(env.DB);
    vi.spyOn(env.DB, "prepare").mockImplementation((sql) => {
      if (sql.startsWith("INSERT INTO sync_docs")) saving = true;
      return prepare(sql);
    });
    vi.spyOn(env.DB, "batch").mockImplementation(async (list) => {
      if (saving && !raced) {
        raced = true;
        await pushDocs(
          data,
          "colorist",
          [
            {
              kind: "settings",
              id: "settings",
              baseRev: 2,
              body: aSettingsDoc({ colors: { MATH140: "teal" } }),
            },
          ],
          new Date(),
        );
      }
      return batch(list) as never;
    });
    const added = await call(token, "terpsicle_add_course", {
      plan_id: "plan_colorist",
      course: "CMSC330",
      section: "0101",
    }).finally(() => vi.restoreAllMocks());
    expect(raced).toBe(true);
    expect(added.value).toMatchObject({
      status: "saved",
      plan: { courses: [{ course: "CMSC330" }] },
    });
    const stored = await docsForChange(data, "colorist");
    expect(stored.plans[0]?.doc.courses).toHaveLength(1);
    expect(stored.settings?.doc.colors).toEqual({ MATH140: "teal" });
  });

  it("says what's wrong with a section or course that isn't there", async () => {
    const token = await connected("mistaken", ["read", "plans:write"]);
    await seedDocs("mistaken");
    const section = await call(token, "terpsicle_add_course", {
      plan_id: "plan_mistaken",
      course: "CMSC330",
      section: "0909",
    });
    expect(section.error).toMatch(/isn't a section of CMSC330/);
    const plan = await call(token, "terpsicle_add_course", {
      plan_id: "plan_someone_else",
      course: "CMSC330",
    });
    expect(plan.error).toMatch(/no plan plan_someone_else/);
  });

  it("creates, renames and deletes plans", async () => {
    const token = await connected("creator", ["read", "plans:write"]);
    await seedDocs("creator");
    const made = await call(token, "terpsicle_create_plan", {
      term: "Spring 2027",
      name: "Lighter week",
    });
    const planId: string = made.value.plan.id;
    expect(made.value.plan.name).toBe("Lighter week");
    await call(token, "terpsicle_rename_plan", {
      plan_id: planId,
      name: "Light",
    });
    const list = await call(token, "terpsicle_list_plans");
    expect(list.text).toContain('"name":"Light"');
    const gone = await call(token, "terpsicle_delete_plan", {
      plan_id: planId,
    });
    expect(gone.value.status).toBe("saved");
    expect((await call(token, "terpsicle_list_plans")).text).not.toContain(
      planId,
    );
  });

  it("changes a four-year plan and keeps its grades without showing them", async () => {
    const token = await connected("fouryear", ["read", "plans:write"]);
    await seedDocs("fouryear");
    const added = await call(token, "terpsicle_add_four_year_course", {
      plan_id: "fy_fouryear",
      term: "Spring 2027",
      course: "CMSC330",
    });
    expect(added.error).toBeNull();
    expect(added.text).not.toContain("B+");
    expect(added.text).not.toMatch(/grades?"/);
    const semesters = added.value.plan.semesters.map(
      (s: { name: string }) => s.name,
    );
    expect(semesters).toEqual(["Fall 2026", "Spring 2027"]);
    const moved = await call(token, "terpsicle_move_four_year_entry", {
      plan_id: "fy_fouryear",
      entry_id: "entry_one",
      term: "202701",
    });
    expect(moved.value.plan.semesters).toHaveLength(1);
    const stored = await docsForChange(userDataForJob(env), "fouryear");
    expect(stored.fourYear[0]?.doc.grades).toEqual({ entry_one: "B+" });
  });

  it("needs plans:write", async () => {
    const token = await connected("readsonly", ["read"]);
    const response = await rpc(token, "terpsicle_create_plan", {
      term: "202701",
    });
    expect(response.status).toBe(403);
    expect(response.headers.get("WWW-Authenticate")).toContain(
      'scope="read plans:write"',
    );
  });

  it("reads again once on a conflict, then says so and saves nothing", async () => {
    await connected("racer", ["read", "plans:write"]);
    await seedDocs("racer");
    const row = await getUser(env.DB, "racer");
    if (!row) throw new Error("no user");
    let builds = 0;
    const result = await save(
      {
        env: testEnv,
        user: toAuthUser(row, { authTestMode: false }),
        data: userDataForJob(env),
        mcp: mcpData(env.DATA),
        now: new Date(),
        origin: ORIGIN,
        request: new Request(`${ORIGIN}/mcp`),
        waitUntil: () => {},
      },
      () => {
        builds += 1;
        // As if another device saved first: a base that's no longer current.
        return {
          docs: [
            {
              kind: "plan",
              id: "plan_racer",
              baseRev: 0,
              body: aPlan({ id: "plan_racer", name: "Stale", courses: [] }),
            },
          ],
          answer: {},
        };
      },
    );
    expect(builds).toBe(2);
    expect(result).toMatchObject({ status: "conflict" });
    const stored = await docsForChange(userDataForJob(env), "racer");
    expect(stored.plans[0]?.doc.name).not.toBe("Stale");
  });
});
