// Terpsicle as an OAuth 2.1 authorization server, for the MCP server at
// /mcp (docs/MCP.md, "Signing in"; docs/AUTH.md,
// "Apps that act for you"). @cloudflare/workers-oauth-provider does the
// protocol: metadata (RFC 8414), the token endpoint with rotating refresh
// tokens and revocation (RFC 7009), PKCE S256 only, exact redirect URIs,
// Client ID Metadata Documents and, as a fallback, Dynamic Client
// Registration, resource indicators (RFC 8707) and `iss` on redirects
// (RFC 9207). Tokens and codes are kept only as hashes, in KV OAUTH_KV. It
// needs no nodejs_compat.
//
// The authorize step is ours: the person signs in with the same UMD-only
// Google sign-in as the app, then the consent page (/oauth/consent) shows
// the app's name, its domain, where access goes, the scopes and the account.
// Approving writes a row to D1 agent_grants (./agent-grants.ts), which
// Settings lists and /mcp checks on every call with a token.
//
// This file reads the session cookie, so it lives in src/server/auth
// (CLAUDE.md, "Accounts and privacy").
import {
  AuthorizationError,
  type AuthRequest,
  authorizationErrorRedirect,
  CimdFetchError,
  GrantType,
  OAuthAuthorizationServer,
} from "@cloudflare/workers-oauth-provider";
import { z } from "zod";
import { grantableScopes, OFFERED_SCOPES } from "~/core/agents/scopes";
import { signInPagePath } from "~/core/auth";
import {
  type ConsentError,
  ConsentHandleSchema,
  type ConsentView,
  PendingConsentSchema,
} from "~/core/schema/agents";
import { APEX_HOST } from "../apex";
import { clientIp } from "../api/http";
import { hit } from "../counters";
import { keyedHash, randomToken, sha256Hex } from "../crypto";
import {
  deleteGrantsOfClient,
  insertGrant,
  touchGrantById,
} from "./agent-grants";
import { requireUser } from "./guard";
import { getSession } from "./session";

export const AUTHORIZE_PATH = "/oauth/authorize";
export const TOKEN_PATH = "/oauth/token";
export const REGISTER_PATH = "/oauth/register";
export const AS_METADATA_PATH = "/.well-known/oauth-authorization-server";
/** The app's consent page (src/routes/_app/oauth.consent.tsx). */
export const CONSENT_PAGE_PATH = "/oauth/consent";
/** The MCP server, the one resource these tokens are for. */
export const MCP_RESOURCE_PATH = "/mcp";

/** Access tokens live an hour; a refresh brings a new one. */
export const ACCESS_TOKEN_TTL_S = 3_600;
/** A grant ends after 30 days without a refresh… */
export const REFRESH_IDLE_TTL_S = 30 * 86_400;
/** …and after 180 days however often it's used: then the person says yes again. */
export const REFRESH_TTL_S = 180 * 86_400;

/** Our own keys in OAUTH_KV, apart from the library's. */
const RESUME_PREFIX = "terpsicle:resume:";
const CONSENT_PREFIX = "terpsicle:consent:";
/** As long as the library keeps a consent page's handle. */
const PENDING_TTL_S = 600;

/**
 * Per hour, before anything is read or fetched. Authorize is a person's
 * browser, so it's per address. Register and token come from an app's own
 * servers, a few addresses shared by all its users: register is generous
 * per address, and token is counted per client, so a shared address can't
 * lock out an app.
 */
const LIMITS = { authorize: 120, register: 600, token: 6_000 } as const;

const PREVIEW_HOST = /^pr-[1-9][0-9]{0,5}-terpsicle\.zsrobinson\.workers\.dev$/;
const LOOPBACK = new Set(["localhost", "127.0.0.1"]);

/**
 * The issuer for a request: its own origin when it's one of ours (the apex,
 * a PR preview, a local server), so a preview's tokens name the preview.
 * Null for any other host: no issuer is ever built from a forged Host.
 */
export function oauthOrigin(url: URL): string | null {
  const host = url.hostname;
  if (host === APEX_HOST || PREVIEW_HOST.test(host))
    return url.protocol === "https:" ? url.origin : null;
  return LOOPBACK.has(host) ? url.origin : null;
}

export function mcpResource(origin: string): string {
  return `${origin}${MCP_RESOURCE_PATH}`;
}

/** What a grant's tokens carry, sealed by the library under the token. */
export interface GrantProps {
  /** agent_grants.id: the D1 row /mcp checks. */
  grant: string;
}

const servers = new Map<string, OAuthAuthorizationServer<Env>>();

/** The authorization server for one of our origins (one per isolate). */
export function authorizationServer(
  origin: string,
): OAuthAuthorizationServer<Env> {
  const known = servers.get(origin);
  if (known) return known;
  const server = new OAuthAuthorizationServer<Env>({
    issuer: origin,
    resources: [mcpResource(origin)],
    authorizeEndpoint: `${origin}${AUTHORIZE_PATH}`,
    tokenEndpoint: `${origin}${TOKEN_PATH}`,
    clientRegistrationEndpoint: `${origin}${REGISTER_PATH}`,
    scopesSupported: [...OFFERED_SCOPES],
    clientIdMetadataDocumentEnabled: true,
    accessTokenTTL: ACCESS_TOKEN_TTL_S,
    refreshTokenTTL: REFRESH_TTL_S,
    refreshTokenIdleTTL: REFRESH_IDLE_TTL_S,
    // A refresh is use too: Settings' "last used", and what the daily job's
    // idle sweep goes by, move with it.
    tokenExchangeCallback: async ({ grantType, props, env }) => {
      if (grantType !== GrantType.REFRESH_TOKEN) return;
      const grant = z.object({ grant: z.string() }).safeParse(props);
      if (grant.success)
        await touchGrantById(env.DB, grant.data.grant, new Date());
    },
    // The check that failed, never the request: a client id, redirect URI
    // or code could name someone (docs/decisions.md, "Logs keep no
    // addresses").
    onError: ({ code, status }) => {
      console.warn({ oauth: code, status });
    },
  });
  servers.set(origin, server);
  return server;
}

function redirect(location: string, headers = new Headers()): Response {
  headers.set("Location", location);
  headers.set("Cache-Control", "no-store");
  return new Response(null, { status: 302, headers });
}

function consentError(origin: string, error: ConsentError): Response {
  return redirect(`${origin}${CONSENT_PAGE_PATH}?error=${error}`);
}

function tooMany(): Response {
  return new Response(
    JSON.stringify({
      error: "temporarily_unavailable",
      error_description:
        "Too many requests from this address. Try again later.",
    }),
    {
      status: 429,
      headers: {
        "Content-Type": "application/json",
        "Retry-After": "3600",
        "Cache-Control": "no-store",
      },
    },
  );
}

async function overLimit(
  request: Request,
  env: Env,
  kind: keyof typeof LIMITS,
  now: Date,
): Promise<boolean> {
  let who = clientIp(request);
  if (kind === "token") {
    const form = await request
      .clone()
      .formData()
      .catch(() => null);
    const clientId = form?.get("client_id");
    if (typeof clientId === "string" && clientId.length > 0)
      who = `client:${clientId}`;
  }
  const key = await keyedHash(env.DATA, who);
  const count = await hit(
    env.DB,
    `oauth-${kind}:${key}`,
    { seconds: 3_600 },
    now,
  );
  return count > LIMITS[kind];
}

/** Whether a path is the authorization server's (this file answers it). */
export function isOAuthPath(pathname: string): boolean {
  return (
    pathname === AUTHORIZE_PATH ||
    pathname === TOKEN_PATH ||
    pathname === REGISTER_PATH ||
    pathname === AS_METADATA_PATH ||
    pathname.startsWith(`${AS_METADATA_PATH}/`)
  );
}

/** The authorization server's routes; see `isOAuthPath`. */
export async function handleOAuth(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  now: Date,
): Promise<Response> {
  const url = new URL(request.url);
  const origin = oauthOrigin(url);
  if (!origin) return new Response("Not found", { status: 404 });
  const server = authorizationServer(origin);
  if (url.pathname === AUTHORIZE_PATH) {
    if (request.method === "GET") {
      if (await overLimit(request, env, "authorize", now)) return tooMany();
      return authorizeStart(request, env, server, origin, now);
    }
    if (request.method === "POST")
      return authorizeDecide(request, env, server, origin, now);
    return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
  }
  if (request.method === "POST") {
    const kind = url.pathname === REGISTER_PATH ? "register" : "token";
    if (await overLimit(request, env, kind, now)) return tooMany();
  }
  return server.fetch(request, env, ctx);
}

const resumeKey = (id: string) => `${RESUME_PREFIX}${id}`;
const consentKey = async (handle: string) =>
  `${CONSENT_PREFIX}${await sha256Hex(handle)}`;

/**
 * GET /oauth/authorize: checks the app's request, sends someone signed out
 * through /signin (keeping the request in KV, since its URL is too long for
 * a return path) and back, then opens the consent page.
 */
async function authorizeStart(
  request: Request,
  env: Env,
  server: OAuthAuthorizationServer<Env>,
  origin: string,
  now: Date,
): Promise<Response> {
  const url = new URL(request.url);
  const resume = url.searchParams.get("resume");
  let query = url.search.slice(1);
  if (resume !== null) {
    const stored = /^[A-Za-z0-9_-]{16,64}$/.test(resume)
      ? await env.OAUTH_KV.get(resumeKey(resume))
      : null;
    if (stored === null) return consentError(origin, "expired");
    query = stored;
  }
  const oauth = server.getOAuthApi(env);
  let authRequest: AuthRequest;
  try {
    authRequest = await oauth.parseAuthRequest(
      new Request(`${origin}${AUTHORIZE_PATH}?${query}`, {
        headers: request.headers,
      }),
    );
  } catch (error) {
    return authorizeFailed(error, origin);
  }
  // PKCE S256 for every client. The library asks it only of public ones,
  // and registration is open, so an app could register with a secret to
  // skip it. The redirect URI is checked by now, so the app hears why.
  if (!authRequest.codeChallenge || authRequest.codeChallengeMethod !== "S256")
    return redirect(
      authorizationErrorRedirect(
        authRequest,
        "invalid_request",
        "PKCE with S256 is required.",
      ),
    );

  const session = await getSession(request, env, now);
  if (!session) {
    const id = resume ?? randomToken(16);
    await env.OAUTH_KV.put(resumeKey(id), query, {
      expirationTtl: PENDING_TTL_S,
    });
    return redirect(
      `${origin}${signInPagePath(`${AUTHORIZE_PATH}?resume=${id}`)}`,
    );
  }

  let details: Awaited<ReturnType<typeof oauth.describeConsent>>;
  try {
    details = await oauth.describeConsent(authRequest);
  } catch (error) {
    return authorizeFailed(error, origin);
  }
  const consent = await oauth.beginConsent(authRequest);
  const requested = grantableScopes(authRequest.scope);
  const view: ConsentView = {
    clientName: details.clientName.slice(0, 200),
    clientDomain: details.clientDomain?.slice(0, 253) ?? null,
    redirectHost: details.redirectHost.slice(0, 253),
    redirectIsLoopback: details.redirectIsLoopback,
    // An app that names none of our scopes (Gemini's custom apps, which
    // can't ask again later) starts from them all, as one that follows our
    // 401 does. The person sees each and can untick any but read.
    requested: requested.length > 0 ? requested : [...OFFERED_SCOPES],
  };
  await env.OAUTH_KV.put(
    await consentKey(consent.handle),
    JSON.stringify({
      userId: session.user.id,
      clientId: authRequest.clientId,
      consent: view,
    }),
    { expirationTtl: PENDING_TTL_S },
  );
  if (resume !== null) await env.OAUTH_KV.delete(resumeKey(resume));
  // The library's consent cookie binds the handle to this browser.
  const headers = new Headers();
  for (const cookie of consent.headers.getSetCookie())
    headers.append("Set-Cookie", cookie);
  return redirect(
    `${origin}${CONSENT_PAGE_PATH}?h=${encodeURIComponent(consent.handle)}`,
    headers,
  );
}

/**
 * A request the library refused. Back to the app only when the library
 * vouches for its redirect URI; otherwise our page says what went wrong.
 */
function authorizeFailed(error: unknown, origin: string): Response {
  if (error instanceof AuthorizationError && error.redirectTo)
    return redirect(error.redirectTo);
  if (error instanceof CimdFetchError)
    return consentError(origin, "unverified");
  if (error instanceof AuthorizationError)
    return consentError(origin, "invalid");
  throw error;
}

/** What the consent page shows for its handle, to the account that opened it. */
export async function consentView(
  env: Pick<Env, "OAUTH_KV">,
  handle: string,
  userId: string,
): Promise<ConsentView | null> {
  const pending = PendingConsentSchema.safeParse(
    await env.OAUTH_KV.get(await consentKey(handle), "json"),
  );
  if (!pending.success || pending.data.userId !== userId) return null;
  return pending.data.consent;
}

/**
 * POST /oauth/authorize, the consent form: Allow or Don't allow. Needs our
 * own origin and the session that opened the page, plus the library's
 * browser-bound cookie for the handle.
 *
 * The page posts it with fetch and `Accept: application/json`, and gets
 * `{ location }` to go to: the app's CSP has `form-action 'self'`, which
 * browsers also apply to a form's redirect, so a plain form couldn't hand
 * the code back to the app's own address. Without that header it answers
 * the redirect itself.
 */
async function authorizeDecide(
  request: Request,
  env: Env,
  server: OAuthAuthorizationServer<Env>,
  origin: string,
  now: Date,
): Promise<Response> {
  const auth = await requireUser(request, env, now);
  if (!auth.ok) return auth.response;
  const user = auth.session.user;
  const asJson = request.headers.get("Accept")?.includes("application/json");
  const go = (location: string, headers = new Headers()): Response => {
    if (!asJson) return redirect(location, headers);
    headers.set("Content-Type", "application/json");
    headers.set("Cache-Control", "no-store");
    return new Response(JSON.stringify({ location }), { headers });
  };
  const failed = (error: ConsentError) =>
    go(`${origin}${CONSENT_PAGE_PATH}?error=${error}`);
  const form = await request.formData();
  const handle = ConsentHandleSchema.safeParse(form.get("handle"));
  if (!handle.success) return failed("expired");
  const key = await consentKey(handle.data);
  const pending = PendingConsentSchema.safeParse(
    await env.OAUTH_KV.get(key, "json"),
  );
  if (!pending.success || pending.data.userId !== user.id)
    return failed("expired");
  await env.OAUTH_KV.delete(key);

  const oauth = server.getOAuthApi(env);
  const scopes = grantableScopes(form.getAll("scope").map(String));
  try {
    if (form.get("decision") !== "allow" || scopes.length === 0) {
      const denied = await oauth.denyConsent(request, handle.data);
      return go(denied.redirectTo, denied.headers);
    }
    const approved = await oauth.approveConsent(request, handle.data, {
      scope: scopes,
    });
    const granted = grantableScopes(approved.request.scope);
    const id = randomToken(16);
    const props: GrantProps = { grant: id };
    const { redirectTo } = await oauth.completeAuthorization({
      request: approved.request,
      userId: user.id,
      metadata: { grant: id },
      scope: granted,
      props,
      // A new yes for the same app (a step-up, or connecting it again)
      // replaces the old one, so no older refresh token outlives it and
      // Settings lists the app once.
      revokeExistingGrants: true,
    });
    const { consent } = pending.data;
    await deleteGrantsOfClient(env.DB, user.id, pending.data.clientId);
    await insertGrant(env.DB, {
      id,
      user_id: user.id,
      client_id: pending.data.clientId,
      client_name: consent.clientName,
      client_domain: consent.clientDomain,
      redirect_host: consent.redirectHost,
      scopes: granted.join(" "),
      created_at: now.toISOString(),
      last_used_at: null,
    });
    return go(redirectTo, approved.headers);
  } catch (error) {
    if (error instanceof AuthorizationError) return failed("expired");
    throw error;
  }
}

/** Ends grants in KV (Disconnect, the purge). Their D1 rows go separately. */
export async function revokeGrants(
  env: Pick<Env, "OAUTH_KV">,
  origin: string,
  userId: string,
  grantIds: readonly string[] | "all",
): Promise<void> {
  const oauth = authorizationServer(origin).getOAuthApi(env as Env);
  let cursor: string | undefined;
  do {
    const page = await oauth.listUserGrants(userId, cursor ? { cursor } : {});
    for (const g of page.items) {
      const ref = z.object({ grant: z.string() }).safeParse(g.metadata);
      if (
        grantIds === "all" ||
        (ref.success && grantIds.includes(ref.data.grant))
      )
        await oauth.revokeGrant(g.id, userId);
    }
    cursor = page.cursor;
  } while (cursor);
}
