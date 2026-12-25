// Worker-test helpers for /mcp's sign-in (imported only by *.test.ts): an
// app registers, a person signs in and allows it, and the app trades the
// code for tokens, all through the Worker (docs/MCP.md, "Signing in").
import {
  createExecutionContext,
  waitOnExecutionContext,
} from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect, vi } from "vitest";
import { handleApi } from "../../api/router";
import { startSession } from "../../auth/session";
import { upsertUser } from "../../auth/store";
import { todoEnv } from "../../todo/testing";
import { createWorker } from "../../worker";

export const ORIGIN = "https://terpsicle.com";
export const REDIRECT = "https://agent.example/callback";
const app = { fetch: vi.fn(async () => new Response("app shell")) };
const worker = createWorker(app);
// Todo on, with its test key, as production has it.
export const testEnv = todoEnv();

export async function send(url: string, init?: RequestInit): Promise<Response> {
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

export async function pkce() {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = b64url(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
  );
  return { verifier, challenge };
}

export interface Person {
  id: string;
  cookie: string;
}

export async function signIn(id: string): Promise<Person> {
  const now = new Date();
  await upsertUser(
    env.DB,
    {
      directoryId: id,
      email: `${id}@terpmail.umd.edu`,
      hd: "terpmail.umd.edu",
      sub: `sub-${id}`,
      name: `Person ${id}`,
    },
    now,
  );
  const setCookie = await startSession(env.DB, id, now);
  return { id, cookie: setCookie.split(";")[0] ?? "" };
}

export async function register(redirect = REDIRECT): Promise<string> {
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

export function authorizeUrl(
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
export async function connect(
  person: Person,
  scopes: string[] = ["read"],
  existingClient?: string,
  /** What the app asks for, when it isn't what the person allows (Gemini asks for nothing). */
  asks: { scope?: string | null; resource?: boolean } = {},
): Promise<{
  access: string;
  refresh: string;
  clientId: string;
  /** The scopes the consent page starts with ticked. */
  ticked: string[];
}> {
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
  const shown = (await view.json()) as { consent: { requested: string[] } };
  expect(shown).toMatchObject({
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
  return {
    access: body.access_token,
    refresh: body.refresh_token,
    clientId,
    ticked: shown.consent.requested,
  };
}
