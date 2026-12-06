import { DRIFT_FIELDS } from "./compare";

// The drift check's Prometheus text exposition (docs/ACCURACY.md has what
// each metric means). One file per run, written whole.

/** Fields counted beside DRIFT_FIELDS: a term or department one side lacks. */
export const LISTING_FIELDS = ["term", "department"] as const;
export const ALL_FIELDS = [...LISTING_FIELDS, ...DRIFT_FIELDS] as const;

export interface TermReport {
  term: string;
  departments: number;
  courses: number;
  sections: number;
  /** Departments that couldn't be read this run (either side). */
  errors: number;
  mismatches: Partial<Record<string, number>>;
  timing: Partial<Record<string, number>>;
  /** Seconds since terpsicle.com's catalog crawl of the term; null when unknown. */
  catalogAgeSeconds: number | null;
  /** Seconds since terpsicle.com last refreshed the term's seats. */
  seatsAgeSeconds: number | null;
  /** How far terpsicle.com's seat time is behind Testudo's own "as of" stamp, in seconds (0 when level). */
  seatsLagSeconds: number | null;
}

export interface RunReport {
  up: boolean;
  /** Unix seconds of this run's end when it succeeded, else the last success known. */
  lastSuccess: number | null;
  durationSeconds: number;
  requests: { testudo: number; terpsicle: number };
  terms: TermReport[];
}

const HELP: Record<string, [string, string]> = {
  terpsicle_drift_up: [
    "gauge",
    "1 when the last run compared Testudo with terpsicle.com, 0 when it couldn't.",
  ],
  terpsicle_drift_last_success_timestamp_seconds: [
    "gauge",
    "Unix time of the last run that completed.",
  ],
  terpsicle_drift_duration_seconds: ["gauge", "How long the last run took."],
  terpsicle_drift_requests: ["gauge", "Requests the last run made, by source."],
  terpsicle_drift_mismatches: [
    "gauge",
    "Fields where terpsicle.com differs from Testudo in the last run's sample, after the timing re-check.",
  ],
  terpsicle_drift_timing_differences: [
    "gauge",
    "Differences that terpsicle.com's next refresh resolved within the re-check window (not mismatches).",
  ],
  terpsicle_drift_checked_departments: [
    "gauge",
    "Departments compared in the last run.",
  ],
  terpsicle_drift_checked_courses: [
    "gauge",
    "Courses compared in the last run.",
  ],
  terpsicle_drift_checked_sections: [
    "gauge",
    "Sections compared in the last run.",
  ],
  terpsicle_drift_errors: [
    "gauge",
    "Departments the last run couldn't read from either side.",
  ],
  terpsicle_catalog_age_seconds: [
    "gauge",
    "Seconds since terpsicle.com's last catalog crawl of the term.",
  ],
  terpsicle_seats_age_seconds: [
    "gauge",
    "Seconds since terpsicle.com last refreshed the term's seat counts.",
  ],
  terpsicle_seats_lag_seconds: [
    "gauge",
    "How far terpsicle.com's seat counts are behind Testudo's own 'Open Seats as of' time.",
  ],
};

function label(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\n/g, "\\n");
}

export function exposition(report: RunReport): string {
  const lines: string[] = [];
  const series = new Map<string, string[]>();
  const add = (
    name: string,
    labels: Record<string, string>,
    value: number | null,
  ) => {
    if (value === null || !Number.isFinite(value)) return;
    const l = Object.entries(labels)
      .map(([k, v]) => `${k}="${label(v)}"`)
      .join(",");
    const list = series.get(name) ?? [];
    list.push(`${name}${l ? `{${l}}` : ""} ${value}`);
    series.set(name, list);
  };

  add("terpsicle_drift_up", {}, report.up ? 1 : 0);
  add("terpsicle_drift_last_success_timestamp_seconds", {}, report.lastSuccess);
  add("terpsicle_drift_duration_seconds", {}, round(report.durationSeconds));
  add(
    "terpsicle_drift_requests",
    { source: "testudo" },
    report.requests.testudo,
  );
  add(
    "terpsicle_drift_requests",
    { source: "terpsicle" },
    report.requests.terpsicle,
  );
  for (const t of report.terms) {
    for (const field of ALL_FIELDS) {
      add(
        "terpsicle_drift_mismatches",
        { term: t.term, field },
        t.mismatches[field] ?? 0,
      );
    }
    for (const field of DRIFT_FIELDS) {
      add(
        "terpsicle_drift_timing_differences",
        { term: t.term, field },
        t.timing[field] ?? 0,
      );
    }
    add("terpsicle_drift_checked_departments", { term: t.term }, t.departments);
    add("terpsicle_drift_checked_courses", { term: t.term }, t.courses);
    add("terpsicle_drift_checked_sections", { term: t.term }, t.sections);
    add("terpsicle_drift_errors", { term: t.term }, t.errors);
    add("terpsicle_catalog_age_seconds", { term: t.term }, t.catalogAgeSeconds);
    add("terpsicle_seats_age_seconds", { term: t.term }, t.seatsAgeSeconds);
    add("terpsicle_seats_lag_seconds", { term: t.term }, t.seatsLagSeconds);
  }
  for (const [name, list] of series) {
    const [type, help] = HELP[name] ?? ["gauge", name];
    lines.push(`# HELP ${name} ${help}`, `# TYPE ${name} ${type}`, ...list);
  }
  return `${lines.join("\n")}\n`;
}

/** The last success recorded in a previous run's file, so a failed run keeps it. */
export function lastSuccessFrom(previous: string | null): number | null {
  const m = previous
    ? /^terpsicle_drift_last_success_timestamp_seconds (\d+(?:\.\d+)?)$/m.exec(
        previous,
      )
    : null;
  return m?.[1] ? Number(m[1]) : null;
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000;
}
