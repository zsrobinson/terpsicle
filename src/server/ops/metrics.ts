// GET /api/ops/metrics: seat alert delivery and seat freshness as Prometheus
// text, for the owner's Grafana on home-dev (DATA.md §7.1 Monitoring).
// Aggregates only: counts and ages, never a person, address or section.
// Off (404) until the Worker secret OPS_METRICS_TOKEN is set; a scrape sends
// it as a bearer token.
import { timingSafeEqualText } from "~/core/auth/claims";
import {
  ManifestSchema,
  manifestKey,
  TERMS_KEY,
  TermsFileSchema,
} from "~/core/schema";
import { outboxStats } from "../alerts/store";
import { r2Json, readPublished } from "../published";

export const OPS_METRICS_ROUTE = "ops/metrics";

export interface OpsMetricsEnv {
  DB: D1Database;
  DATA: R2Bucket;
  OPS_METRICS_TOKEN?: string;
  SEAT_ALERTS_ENABLED?: string;
  EMAIL?: SendEmail;
}

/** Shorter tokens are treated as unset: a guessable token is no lock. */
const MIN_TOKEN_LENGTH = 32;

export async function handleOpsMetrics(
  request: Request,
  env: OpsMetricsEnv,
  now: Date,
): Promise<Response> {
  const token = env.OPS_METRICS_TOKEN ?? "";
  if (token.length < MIN_TOKEN_LENGTH)
    return new Response("Not found", { status: 404 });
  if (request.method !== "GET")
    return new Response("Method not allowed", {
      status: 405,
      headers: { Allow: "GET" },
    });
  const header = request.headers.get("Authorization") ?? "";
  const given = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!timingSafeEqualText(given, token))
    return new Response("Unauthorized", {
      status: 401,
      headers: { "WWW-Authenticate": "Bearer" },
    });
  return new Response(await renderOpsMetrics(env, now), {
    headers: {
      "Content-Type": "text/plain; version=0.0.4; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

type Sample = [labels: Record<string, string>, value: number];

function family(
  name: string,
  help: string,
  samples: readonly Sample[],
): string {
  const lines = [`# HELP ${name} ${help}`, `# TYPE ${name} gauge`];
  for (const [labels, value] of samples) {
    const pairs = Object.entries(labels).map(
      ([k, v]) => `${k}="${v.replace(/["\\\n]/g, "")}"`,
    );
    lines.push(
      `${name}${pairs.length > 0 ? `{${pairs.join(",")}}` : ""} ${value}`,
    );
  }
  return lines.join("\n");
}

const ageSeconds = (iso: string | null, now: Date) =>
  iso === null
    ? 0
    : Math.max(0, Math.round((now.getTime() - Date.parse(iso)) / 1000));

export async function renderOpsMetrics(
  env: OpsMetricsEnv,
  now: Date,
): Promise<string> {
  const since = new Date(now.getTime() - 86_400_000).toISOString();
  const read = r2Json(env.DATA);
  const [stats, watches, terms] = await Promise.all([
    outboxStats(env.DB, since),
    env.DB.prepare("SELECT COUNT(*) AS n FROM seat_watches").first<{
      n: number;
    }>(),
    readPublished(read, TERMS_KEY, TermsFileSchema),
  ]);
  const active = (terms?.terms ?? []).filter((t) => t.status === "active");
  const manifests = await Promise.all(
    active.map(async (t) => ({
      term: t.id,
      manifest: await readPublished(read, manifestKey(t.id), ManifestSchema),
    })),
  );
  const families = [
    family(
      "terpsicle_seat_alerts_enabled",
      "1 while seat alerts can send (flag on and an EMAIL binding).",
      [[{}, env.SEAT_ALERTS_ENABLED === "true" && env.EMAIL ? 1 : 0]],
    ),
    family("terpsicle_seat_watches", "Seat watches, all terms.", [
      [{}, watches?.n ?? 0],
    ]),
    family(
      "terpsicle_seat_alerts_24h",
      "Seat alerts decided in the last 24 hours, by delivery status.",
      Object.entries(stats.byStatus).map(([status, n]) => [{ status }, n]),
    ),
    family(
      "terpsicle_seat_alerts_waiting",
      "Seat alerts pending or waiting to be tried again.",
      [[{}, stats.waiting]],
    ),
    family(
      "terpsicle_seat_alerts_oldest_waiting_seconds",
      "Age of the oldest seat alert still waiting; 0 when none.",
      [[{}, ageSeconds(stats.oldestWaitingAt, now)]],
    ),
    family(
      "terpsicle_seats_fetched_age_seconds",
      "Time since the seats job last fetched each active term's counts.",
      manifests
        .filter((m) => m.manifest?.seats)
        .map((m) => [
          { term: m.term },
          ageSeconds(m.manifest?.seats?.fetchedAt ?? null, now),
        ]),
    ),
  ];
  return `${families.join("\n")}\n`;
}
