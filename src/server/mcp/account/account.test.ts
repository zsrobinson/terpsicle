import {
  createExecutionContext,
  waitOnExecutionContext,
} from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";
import { type SyncPushDoc, TODO_MAX_HIDDEN } from "~/core/schema";
import { newYorkDateOf } from "~/core/time/zones";
import { ownTaskDue } from "~/core/todo/tasks";
import {
  aFourYear,
  aFourYearEntry,
  anIdentity,
  aPlan,
  aSettingsDoc,
} from "~/fixtures";
import { handleApi } from "../../api/router";
import { authorizationServer } from "../../auth/oauth";
import { purgeDueAccounts } from "../../auth/purge";
import { startSession } from "../../auth/session";
import { upsertUser } from "../../auth/store";
import { userDataForJob } from "../../security/user-keys";
import { pushDocs } from "../../sync/store";
import { todoEnv } from "../../todo/testing";
import { createWorker } from "../../worker";

// /mcp's account tools end to end (docs/MCP.md, "Signing in"): an app
// registers, a person signs in and allows it, the app trades the code for
// tokens and calls /mcp with them. Without a token the public tools still
// answer and an account tool asks for sign-in. Then what must never happen:
// another account's data, a grade, a tool past its scope, a token after
// Disconnect or the purge.

const ORIGIN = "https://terpsicle.com";
const REDIRECT = "https://agent.example/callback";
const app = { fetch: vi.fn(async () => new Response("app shell")) };
const worker = createWorker(app);
// Todo on, with its test key, as production has it.
const testEnv = todoEnv();

async function send(url: string, init?: RequestInit): Promise<Response> {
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

async function pkce() {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = b64url(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
  );
  return { verifier, challenge };
}

interface Person {
  id: string;
  cookie: string;
}

async function signIn(id: string): Promise<Person> {
  const now = new Date();
  await upsertUser(
    env.DB,
    anIdentity({
      directoryId: id,
      email: `${id}@terpmail.umd.edu`,
      sub: `sub-${id}`,
      name: `Person ${id}`,
    }),
    now,
  );
  const setCookie = await startSession(env.DB, id, now);
  return { id, cookie: setCookie.split(";")[0] ?? "" };
}

async function register(redirect = REDIRECT): Promise<string> {
  const response = await send(`${ORIGIN}/oauth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_name: "Test Agent",
      redirect_uris: [redirect],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    }),
  });
  expect(response.status).toBe(201);
  const body = (await response.json()) as { client_id: string };
  return body.client_id;
}

function authorizeUrl(
  clientId: string,
  challenge: string | null,
  {
    scope = "read",
    redirect = REDIRECT,
    resource = true,
  }: { scope?: string | null; redirect?: string; resource?: boolean } = {},
): string {
  const q = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirect,
    state: "state-1",
  });
  if (scope !== null) q.set("scope", scope);
  if (resource) q.set("resource", `${ORIGIN}/mcp`);
  if (challenge) {
    q.set("code_challenge", challenge);
    q.set("code_challenge_method", "S256");
  }
  return `${ORIGIN}/oauth/authorize?${q}`;
}

/** Signs in, allows the app the scopes, and returns its tokens. */
async function connect(
  person: Person,
  scopes: string[] = ["read"],
  existingClient?: string,
  /** What the app asks for, when it isn't what the person allows (Gemini asks for nothing). */
  asks: { scope?: string | null; resource?: boolean } = {},
): Promise<{ access: string; refresh: string; clientId: string }> {
  const clientId = existingClient ?? (await register());
  const { verifier, challenge } = await pkce();
  const start = await send(
    authorizeUrl(clientId, challenge, { scope: scopes.join(" "), ...asks }),
    { headers: { Cookie: person.cookie } },
  );
  expect(start.status).toBe(302);
  const consentPage = new URL(start.headers.get("Location") ?? "");
  expect(consentPage.pathname).toBe("/oauth/consent");
  const handle = consentPage.searchParams.get("h") ?? "";
  const consentCookies = start.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");

  // What the consent page reads.
  const view = await handleApi(
    new Request(`${ORIGIN}/api/agents/consent`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: ORIGIN,
        Cookie: person.cookie,
      },
      body: JSON.stringify({ handle }),
    }),
    testEnv,
    createExecutionContext(),
  );
  expect(await view.json()).toMatchObject({
    status: "ok",
    consent: {
      clientName: "Test Agent",
      clientDomain: null,
      redirectHost: "agent.example",
    },
  });

  const form = new URLSearchParams({ handle, decision: "allow" });
  for (const s of scopes) form.append("scope", s);
  // As the consent page posts it: fetch, with the answer as JSON.
  const decided = await send(`${ORIGIN}/oauth/authorize`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
      Origin: ORIGIN,
      Cookie: `${person.cookie}; ${consentCookies}`,
    },
    body: form,
  });
  expect(decided.status).toBe(200);
  const { location } = (await decided.json()) as { location: string };
  const back = new URL(location);
  expect(`${back.origin}${back.pathname}`).toBe(REDIRECT);
  expect(back.searchParams.get("state")).toBe("state-1");
  expect(back.searchParams.get("iss")).toBe(ORIGIN);
  const code = back.searchParams.get("code") ?? "";

  const tokens = await send(`${ORIGIN}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: REDIRECT,
      client_id: clientId,
      code_verifier: verifier,
      ...(asks.resource === false ? {} : { resource: `${ORIGIN}/mcp` }),
    }),
  });
  expect(tokens.status).toBe(200);
  const body = (await tokens.json()) as {
    access_token: string;
    refresh_token: string;
  };
  return { access: body.access_token, refresh: body.refresh_token, clientId };
}

let nextId = 1;

async function rpc(token: string | null, method: string, params: object = {}) {
  return send(`${ORIGIN}/mcp`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": "2025-06-18",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params }),
  });
}

/** A tool's answer as text (its JSON, or its error words). */
async function call(token: string, name: string, args: object = {}) {
  const response = await rpc(token, "tools/call", { name, arguments: args });
  expect(response.status).toBe(200);
  const text = await response.text();
  const data = text.split("\n").find((l) => l.startsWith("data: "));
  const body = JSON.parse(data ? data.slice(6) : text);
  return {
    text: body.result.content[0].text as string,
    isError: body.result.isError === true,
  };
}

async function seedDocs(person: Person, label: string) {
  const plan = aPlan({ id: `plan_${label}`, name: `${label} plan` });
  const doc = aFourYear({
    id: `fy_${label}`,
    entries: [
      aFourYearEntry({ id: "entry_one", term: "202608", code: "CMSC131" }),
    ],
    grades: { entry_one: "B+" },
  });
  const docs: SyncPushDoc[] = [
    { kind: "plan", id: plan.id, baseRev: 0, body: plan },
    { kind: "settings", id: "settings", baseRev: 0, body: aSettingsDoc() },
    {
      kind: "four-year",
      id: doc.id,
      baseRev: 0,
      body: doc,
    } as unknown as SyncPushDoc,
  ];
  await pushDocs(userDataForJob(env), person.id, docs, new Date());
}

describe("discovery", () => {
  it("publishes both metadata documents for the one /mcp resource", async () => {
    const as = await send(`${ORIGIN}/.well-known/oauth-authorization-server`);
    expect(as.status).toBe(200);
    const meta = (await as.json()) as Record<string, unknown>;
    expect(meta.issuer).toBe(ORIGIN);
    expect(meta.authorization_endpoint).toBe(`${ORIGIN}/oauth/authorize`);
    expect(meta.code_challenge_methods_supported).toEqual(["S256"]);
    // Scopes are offered once their tools exist.
    expect(meta.scopes_supported).toEqual([
      "read",
      "plans:write",
      "todo:write",
      "alerts",
    ]);

    for (const path of [
      "/.well-known/oauth-protected-resource/mcp",
      "/.well-known/oauth-protected-resource",
    ]) {
      const prm = await send(`${ORIGIN}${path}`);
      expect(prm.status).toBe(200);
      expect(prm.headers.get("Access-Control-Allow-Origin")).toBe("*");
      expect(await prm.json()).toMatchObject({
        resource: `${ORIGIN}/mcp`,
        authorization_servers: [ORIGIN],
        scopes_supported: ["read"],
      });
    }
  });

  it("serves the public tools to a call with no token", async () => {
    const list = await rpc(null, "tools/list");
    expect(list.status).toBe(200);
    const text = await list.text();
    expect(text).toContain("umd_search_courses");
    const terms = await rpc(null, "tools/call", {
      name: "umd_list_terms",
      arguments: {},
    });
    expect(terms.status).toBe(200);
    expect(terms.headers.get("WWW-Authenticate")).toBeNull();
  });

  it("lists the account tools to everyone, each saying it needs sign-in", async () => {
    const response = await rpc(null, "tools/list");
    const text = await response.text();
    const data = text.split("\n").find((l) => l.startsWith("data: "));
    const tools = JSON.parse(data ? data.slice(6) : text).result.tools as {
      name: string;
      description: string;
      _meta?: { securitySchemes?: { type: string; scopes?: string[] }[] };
    }[];
    const plans = tools.find((t) => t.name === "terpsicle_list_plans");
    expect(plans?.description).toContain("Needs sign-in to Terpsicle");
    expect(plans?._meta?.securitySchemes).toEqual([
      { type: "oauth2", scopes: ["read"] },
    ]);
    expect(
      tools.find((t) => t.name === "umd_search_courses")?._meta
        ?.securitySchemes,
    ).toEqual([{ type: "noauth" }]);
  });

  it("answers an account tool with no token with the sign-in challenge", async () => {
    const response = await rpc(null, "tools/call", {
      name: "terpsicle_add_course",
      arguments: { plan: "x", course: "CMSC351" },
    });
    expect(response.status).toBe(401);
    const challenge = response.headers.get("WWW-Authenticate") ?? "";
    expect(challenge).toContain(
      `resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/mcp"`,
    );
    // One sign-in covers the call: the base scope plus what the tool needs.
    expect(challenge).toContain('scope="read plans:write"');
    expect(challenge).not.toContain("error=");
    expect(response.headers.get("Access-Control-Expose-Headers")).toContain(
      "WWW-Authenticate",
    );
  });

  it("answers ChatGPT's call with no token in the tool's own words, with its sign-in prompt", async () => {
    const response = await send(`${ORIGIN}/mcp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "MCP-Protocol-Version": "2025-06-18",
        "User-Agent": "openai-mcp/1.0.0",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "terpsicle_list_plans", arguments: {} },
      }),
    });
    expect(response.status).toBe(200);
    const text = await response.text();
    const data = text.split("\n").find((l) => l.startsWith("data: "));
    const result = JSON.parse(data ? data.slice(6) : text).result;
    expect(result.isError).toBe(true);
    const [challenge] = result._meta["mcp/www_authenticate"] as string[];
    expect(challenge).toContain(
      `resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/mcp"`,
    );
    expect(challenge).toContain("error_description=");
  });

  it("refuses a bad token even for a public tool", async () => {
    const response = await rpc("not-a-token", "tools/call", {
      name: "umd_list_terms",
      arguments: {},
    });
    expect(response.status).toBe(401);
    expect(response.headers.get("WWW-Authenticate")).toContain(
      'error="invalid_token"',
    );
  });

  it("says the old address is gone", async () => {
    const response = await send(`${ORIGIN}/mcp/account`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    expect(response.status).toBe(410);
    expect(await response.text()).toContain(`${ORIGIN}/mcp`);
    const metadata = await send(
      `${ORIGIN}/.well-known/oauth-protected-resource/mcp/account`,
    );
    expect(metadata.ok).toBe(false);
  });
});

describe("the OAuth flow", () => {
  it("sends someone signed out through sign-in and back", async () => {
    const clientId = await register();
    const { challenge } = await pkce();
    const start = await send(authorizeUrl(clientId, challenge));
    expect(start.status).toBe(302);
    const signin = new URL(start.headers.get("Location") ?? "");
    expect(signin.pathname).toBe("/signin");
    const back = signin.searchParams.get("return") ?? "";
    expect(back).toMatch(/^\/oauth\/authorize\?resume=[\w-]+$/);
    const person = await signIn("resumer");
    const resumed = await send(`${ORIGIN}${back}&signed-in=1`, {
      headers: { Cookie: person.cookie },
    });
    expect(new URL(resumed.headers.get("Location") ?? "").pathname).toBe(
      "/oauth/consent",
    );
  });

  it("refuses a redirect URI the app didn't register, without going there", async () => {
    const clientId = await register();
    const { challenge } = await pkce();
    const person = await signIn("wrongcb");
    const response = await send(
      authorizeUrl(clientId, challenge, {
        redirect: "https://evil.example/cb",
      }),
      { headers: { Cookie: person.cookie } },
    );
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe(
      `${ORIGIN}/oauth/consent?error=invalid`,
    );
  });

  it("refuses a request with no PKCE challenge", async () => {
    const clientId = await register();
    const person = await signIn("nopkce");
    const response = await send(authorizeUrl(clientId, null), {
      headers: { Cookie: person.cookie },
    });
    expect(response.status).toBe(302);
    const location = new URL(response.headers.get("Location") ?? "");
    expect(location.searchParams.get("code")).toBeNull();
    expect(
      location.searchParams.get("error") ?? location.pathname + location.search,
    ).toMatch(/invalid_request|error=invalid/);
  });

  it("sends the app back with nothing on Don't allow", async () => {
    const person = await signIn("denier");
    const clientId = await register();
    const { challenge } = await pkce();
    const start = await send(authorizeUrl(clientId, challenge), {
      headers: { Cookie: person.cookie },
    });
    const handle =
      new URL(start.headers.get("Location") ?? "").searchParams.get("h") ?? "";
    const cookies = start.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    const denied = await send(`${ORIGIN}/oauth/authorize`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Origin: ORIGIN,
        Cookie: `${person.cookie}; ${cookies}`,
      },
      body: new URLSearchParams({ handle, decision: "deny", scope: "read" }),
    });
    expect(denied.status).toBe(302);
    const back = new URL(denied.headers.get("Location") ?? "");
    expect(back.searchParams.get("error")).toBe("access_denied");
    expect(back.searchParams.get("code")).toBeNull();
    const rows = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM agent_grants WHERE user_id = ?1",
    )
      .bind(person.id)
      .first<{ n: number }>();
    expect(rows?.n).toBe(0);
  });

  it("won't take another account's consent page", async () => {
    const owner = await signIn("pageowner");
    const other = await signIn("pagethief");
    const clientId = await register();
    const { challenge } = await pkce();
    const start = await send(authorizeUrl(clientId, challenge), {
      headers: { Cookie: owner.cookie },
    });
    const handle =
      new URL(start.headers.get("Location") ?? "").searchParams.get("h") ?? "";
    const cookies = start.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    const taken = await send(`${ORIGIN}/oauth/authorize`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Origin: ORIGIN,
        Cookie: `${other.cookie}; ${cookies}`,
      },
      body: new URLSearchParams({ handle, decision: "allow", scope: "read" }),
    });
    expect(taken.headers.get("Location")).toBe(
      `${ORIGIN}/oauth/consent?error=expired`,
    );
  });

  it("refuses a confidential client with no PKCE, too", async () => {
    const reg = await send(`${ORIGIN}/oauth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_name: "Secret Agent",
        redirect_uris: [REDIRECT],
        token_endpoint_auth_method: "client_secret_post",
      }),
    });
    expect(reg.status).toBe(201);
    const { client_id } = (await reg.json()) as { client_id: string };
    const person = await signIn("secretive");
    const response = await send(authorizeUrl(client_id, null), {
      headers: { Cookie: person.cookie },
    });
    expect(response.status).toBe(302);
    const back = new URL(response.headers.get("Location") ?? "");
    expect(`${back.origin}${back.pathname}`).toBe(REDIRECT);
    expect(back.searchParams.get("error")).toBe("invalid_request");
    expect(back.searchParams.get("code")).toBeNull();
    expect(
      new URL(response.headers.get("Location") ?? "").searchParams.get("h"),
    ).toBeNull();
  });

  it("replaces an app's earlier grant when it steps up", async () => {
    const person = await signIn("stepper");
    const first = await connect(person, ["read"]);
    const second = await connect(
      person,
      ["read", "todo:write"],
      first.clientId,
    );
    expect((await rpc(first.access, "tools/list")).status).toBe(401);
    const old = await send(`${ORIGIN}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: first.refresh,
        client_id: first.clientId,
      }),
    });
    expect(old.status).toBe(400);
    expect((await call(second.access, "terpsicle_list_todo")).isError).toBe(
      false,
    );
    const rows = await env.DB.prepare(
      "SELECT scopes FROM agent_grants WHERE user_id = ?1",
    )
      .bind(person.id)
      .all<{ scopes: string }>();
    expect(rows.results.map((r) => r.scopes)).toEqual(["read todo:write"]);
  });

  it("counts a refresh as use", async () => {
    const person = await signIn("refreshuse");
    const { refresh, clientId } = await connect(person);
    await send(`${ORIGIN}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: refresh,
        client_id: clientId,
      }),
    });
    const row = await env.DB.prepare(
      "SELECT last_used_at FROM agent_grants WHERE user_id = ?1",
    )
      .bind(person.id)
      .first<{ last_used_at: string | null }>();
    expect(row?.last_used_at).not.toBeNull();
  });

  it("refreshes, rotating the refresh token", async () => {
    const person = await signIn("refresher");
    const { refresh, clientId } = await connect(person);
    const response = await send(`${ORIGIN}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: refresh,
        client_id: clientId,
      }),
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      access_token: string;
      refresh_token: string;
    };
    expect(body.refresh_token).not.toBe(refresh);
    expect(
      (await call(body.access_token, "terpsicle_list_plans")).isError,
    ).toBe(false);
  });

  it("keeps tokens only as hashes", async () => {
    const person = await signIn("hashes");
    const { access, refresh } = await connect(person);
    const keys = await env.OAUTH_KV.list();
    for (const k of keys.keys) {
      expect(k.name).not.toContain(access);
      expect(k.name).not.toContain(refresh);
      const value = (await env.OAUTH_KV.get(k.name)) ?? "";
      expect(value).not.toContain(access);
      expect(value).not.toContain(refresh);
    }
  });
});

describe("what a connected app can reach", () => {
  it("reads only its own account's plans, and never a grade", async () => {
    const a = await signIn("aaccount");
    const b = await signIn("baccount");
    await seedDocs(a, "alpha");
    await seedDocs(b, "beta");
    const { access } = await connect(a);

    const plans = await call(access, "terpsicle_list_plans");
    expect(plans.text).toContain("plan_alpha");
    expect(plans.text).not.toContain("plan_beta");

    const outputs = await Promise.all(
      [
        "terpsicle_list_plans",
        "terpsicle_get_four_year_plan",
        "terpsicle_get_settings",
        "terpsicle_get_notification_settings",
      ].map((name) => call(access, name)),
    );
    const fourYear = outputs[1]?.text ?? "";
    expect(fourYear).toContain("CMSC131");
    for (const out of outputs) {
      expect(out.isError).toBe(false);
      expect(out.text).not.toMatch(/grades?"/i);
      expect(out.text).not.toContain("B+");
      expect(out.text).not.toContain("beta");
    }
  });

  it("can't change another account's tasks", async () => {
    const a = await signIn("ataskowner");
    const b = await signIn("btaskowner");
    const tokenA = (await connect(a, ["read", "todo:write"])).access;
    const tokenB = (await connect(b, ["read", "todo:write"])).access;
    const saved = await call(tokenB, "terpsicle_save_task", {
      title: "B's task",
    });
    expect(saved.isError).toBe(false);
    const uid = (JSON.parse(saved.text) as { item: { uid: string } }).item.uid;

    // A names B's task: nothing of B's changes.
    for (const [name, args] of [
      ["terpsicle_delete_task", { uid }],
      ["terpsicle_set_task_done", { uid, done: true }],
      ["terpsicle_save_task", { uid, title: "A's now" }],
    ] as const) {
      const answer = await call(tokenA, name, args);
      expect(answer.isError).toBe(true);
      expect(answer.text).toContain(`they have no Todo item ${uid}`);
    }
    const listB = await call(tokenB, "terpsicle_list_todo");
    expect(listB.text).toContain("B's task");
    expect(JSON.parse(listB.text).done).toEqual([]);
    expect((await call(tokenA, "terpsicle_list_todo")).text).not.toContain(
      "B's task",
    );
  });

  it("changes only what it's given of a task", async () => {
    const person = await signIn("taskeditor");
    const { access } = await connect(person, ["read", "todo:write"]);
    const save = async (args: object) => {
      const answer = await call(access, "terpsicle_save_task", args);
      return answer.isError ? answer.text : JSON.parse(answer.text).item;
    };
    const dueDate = newYorkDateOf(Date.now() + 5 * 86_400_000);
    const later = newYorkDateOf(Date.now() + 6 * 86_400_000);
    const made = await save({
      title: "Essay",
      course: "ENGL101",
      dueDate,
      dueTime: "17:30",
    });
    const { uid } = made;
    expect(await save({ uid, title: "Essay draft" })).toEqual({
      ...made,
      title: "Essay draft",
    });
    expect(await save({ uid, dueDate: later })).toMatchObject({
      title: "Essay draft",
      courseCode: "ENGL101",
      ...ownTaskDue(later, 17 * 60 + 30),
    });
    expect(await save({ uid, dueTime: null })).toMatchObject({
      dueDate: later,
      dueAt: null,
    });
    expect(await save({ uid, dueTime: "09:00" })).toMatchObject(
      ownTaskDue(later, 9 * 60),
    );
    // No date, no time.
    expect(await save({ uid, dueDate: null, course: null })).toMatchObject({
      title: "Essay draft",
      courseCode: null,
      dueDate: null,
      dueAt: null,
    });
    expect(await save({ uid, dueTime: "09:00" })).toBe(
      "A dueTime needs a dueDate.",
    );
    expect(await save({ dueDate })).toBe("A new task needs a title.");
  });

  it("says so when it hides a course that isn't there, or one too many", async () => {
    const person = await signIn("hider");
    const { access } = await connect(person, ["read", "todo:write"]);
    for (const course of ["CMSC351", "MATH140"])
      await call(access, "terpsicle_save_task", { title: "Read", course });
    const hide = (key: string, hidden = true) =>
      call(access, "terpsicle_hide_todo_course", { key, hidden });
    const hiddenNow = async () =>
      JSON.parse((await call(access, "terpsicle_list_todo")).text).hidden;

    const wrong = await hide("cmsc 351");
    expect(wrong.isError).toBe(true);
    expect(wrong.text).toContain('is in "cmsc 351"');
    // Their own tasks have no course to hide.
    await call(access, "terpsicle_save_task", { title: "Buy a calculator" });
    expect((await hide("Other")).isError).toBe(true);
    expect((await hide("CMSC351")).isError).toBe(false);
    expect(await hiddenNow()).toEqual(["CMSC351"]);

    await env.DB.batch(
      Array.from({ length: TODO_MAX_HIDDEN - 1 }, (_, i) =>
        env.DB.prepare(
          "INSERT INTO todo_hidden (user_id, course_key, hidden_at) VALUES (?1, ?2, ?3)",
        ).bind(person.id, `Old club ${i}`, new Date().toISOString()),
      ),
    );
    const full = await hide("MATH140");
    expect(full.isError).toBe(true);
    expect(full.text).toContain("100 courses");
    expect((await hide("CMSC351")).isError).toBe(false);
    // One whose items are gone can still be shown again.
    expect((await hide("Old club 0", false)).isError).toBe(false);
    expect((await hide("MATH140")).isError).toBe(false);
    expect(await hiddenNow()).toContain("MATH140");
  });

  it("checks off the person's own items, over and over", async () => {
    const person = await signIn("checker");
    const { access } = await connect(person, ["read", "todo:write"]);
    const saved = await call(access, "terpsicle_save_task", { title: "Read" });
    const { uid } = JSON.parse(saved.text).item;
    for (const done of [true, true, false, false])
      expect(
        (await call(access, "terpsicle_set_task_done", { uid, done })).isError,
      ).toBe(false);
  });

  it("holds Todo's range to the route's own limit", async () => {
    const person = await signIn("ranger");
    const { access } = await connect(person);
    const wide = await call(access, "terpsicle_list_todo", {
      from: "2000-01-01",
      to: "2100-12-31",
    });
    expect(wide.isError).toBe(true);
    expect(wide.text).toMatch(/didn't accept/);
  });

  it("asks for a scope the token doesn't have, keeping the ones it does", async () => {
    const person = await signIn("readonly");
    const { access } = await connect(person, ["read"]);
    const response = await rpc(access, "tools/call", {
      name: "terpsicle_save_task",
      arguments: { title: "Nope" },
    });
    expect(response.status).toBe(403);
    const challenge = response.headers.get("WWW-Authenticate") ?? "";
    expect(challenge).toContain('error="insufficient_scope"');
    expect(challenge).toContain('scope="read todo:write"');
    // Nothing was saved.
    expect((await call(access, "terpsicle_list_todo")).text).not.toContain(
      "Nope",
    );
  });

  it("works for an app that names no resource or scope, as Gemini's custom apps do", async () => {
    const person = await signIn("geminilike");
    await seedDocs(person, "geminilike");
    // The person allows more than the app asked for, on the consent page.
    const { access } = await connect(
      person,
      ["read", "todo:write"],
      undefined,
      {
        scope: null,
        resource: false,
      },
    );
    expect((await call(access, "terpsicle_list_plans")).text).toContain(
      "geminilike plan",
    );
    const created = await call(access, "terpsicle_save_task", {
      title: "From Gemini",
    });
    expect(created.isError).toBe(false);
  });

  it("still answers the public tools with a token", async () => {
    const person = await signIn("publicwithtoken");
    const { access } = await connect(person);
    // This file seeds no published data, so the tool may say the data
    // didn't load; what matters is that it ran for a token, with no challenge.
    const response = await rpc(access, "tools/call", {
      name: "umd_list_terms",
      arguments: {},
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("WWW-Authenticate")).toBeNull();
  });

  it("lists every tool with annotations, and no tool takes an account", async () => {
    const person = await signIn("lister");
    const { access } = await connect(person);
    const response = await rpc(access, "tools/list");
    const text = await response.text();
    const data = text.split("\n").find((l) => l.startsWith("data: "));
    const tools = JSON.parse(data ? data.slice(6) : text).result.tools as {
      name: string;
      annotations: Record<string, boolean>;
      inputSchema: { properties?: Record<string, unknown> };
    }[];
    expect(tools.map((t) => t.name)).toContain("umd_watch_section");
    for (const t of tools) {
      expect(typeof t.annotations.readOnlyHint).toBe("boolean");
      for (const key of Object.keys(t.inputSchema.properties ?? {}))
        expect(key).not.toMatch(/user|account|directory/i);
    }
    expect(
      tools.find((t) => t.name === "terpsicle_delete_task")?.annotations
        .destructiveHint,
    ).toBe(true);
  });
});

describe("ending a connection", () => {
  it("doesn't bring an app back when someone deletes their account and signs in again", async () => {
    const person = await signIn("undoer");
    const { access, refresh, clientId } = await connect(person);
    const deleted = await handleApi(
      new Request(`${ORIGIN}/api/account/delete`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: ORIGIN,
          Cookie: person.cookie,
        },
        body: "{}",
      }),
      testEnv,
      createExecutionContext(),
    );
    expect(deleted.status).toBe(200);
    // Undo: signing in again keeps the account.
    await signIn("undoer");
    expect((await rpc(access, "tools/list")).status).toBe(401);
    const refreshed = await send(`${ORIGIN}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: refresh,
        client_id: clientId,
      }),
    });
    expect(refreshed.status).toBe(400);
  });

  it("refuses a tool past its scope even inside a batch", async () => {
    const person = await signIn("batcher");
    const { access } = await connect(person, ["read"]);
    const response = await send(`${ORIGIN}/mcp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "MCP-Protocol-Version": "2025-06-18",
        Authorization: `Bearer ${access}`,
      },
      body: JSON.stringify([
        { jsonrpc: "2.0", id: 1, method: "tools/list" },
        {
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: {
            name: "terpsicle_delete_task",
            arguments: { uid: "own-abcdefgh" },
          },
        },
      ]),
    });
    expect(response.status).toBe(403);
  });

  it("stops a token at once on Disconnect", async () => {
    const person = await signIn("disconnects");
    const { access } = await connect(person);
    const list = await handleApi(
      new Request(`${ORIGIN}/api/agents/list`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: ORIGIN,
          Cookie: person.cookie,
        },
        body: "{}",
      }),
      testEnv,
      createExecutionContext(),
    );
    const { grants } = (await list.json()) as { grants: { id: string }[] };
    expect(grants).toHaveLength(1);
    const off = await handleApi(
      new Request(`${ORIGIN}/api/agents/disconnect`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: ORIGIN,
          Cookie: person.cookie,
        },
        body: JSON.stringify({ id: grants[0]?.id }),
      }),
      testEnv,
      createExecutionContext(),
    );
    expect(off.status).toBe(200);
    expect((await rpc(access, "tools/list")).status).toBe(401);
  });

  it("stops every app when the account is deleted, and the purge revokes them", async () => {
    const person = await signIn("purgeme");
    const { access } = await connect(person);
    const past = new Date(Date.now() - 86_400_000).toISOString();
    await env.DB.prepare(
      "UPDATE users SET status = 'deleting', delete_after = ?2 WHERE id = ?1",
    )
      .bind(person.id, past)
      .run();
    // Deleting: stopped already.
    expect((await rpc(access, "tools/list")).status).toBe(401);
    const report = await purgeDueAccounts(testEnv, new Date());
    expect(report.errors).toEqual([]);
    const oauth = authorizationServer(ORIGIN).getOAuthApi(env);
    expect((await oauth.listUserGrants(person.id)).items).toEqual([]);
    const rows = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM agent_grants WHERE user_id = ?1",
    )
      .bind(person.id)
      .first<{ n: number }>();
    expect(rows?.n).toBe(0);
  });
});
