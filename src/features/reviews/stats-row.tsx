import type { PlanetTerpTotals } from "~/core/schema";

// /reviews' numbers (owner, 2026-09-29: as PlanetTerp's front page counts
// its courses, professors, reviews and grades): four figures in one compact
// row, under the search they back up. Facts, set as facts: 18px tabular
// numerals over 12px muted labels, no count-up.

export function StatsRow({ totals }: { totals: PlanetTerpTotals }) {
  const stats: [string, number][] = [
    ["Courses", totals.courses],
    ["Professors", totals.professors],
    ["Reviews", totals.reviews],
    ["Course grades", totals.grades],
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
      {stats.map(([label, n]) => (
        // The number over its label, but the label first for a screen reader.
        <div key={label} className="flex min-w-0 flex-col-reverse">
          <dt className="emph-secondary text-xs">{label}</dt>
          <dd className="tnum font-semibold text-fg text-lg">
            {n.toLocaleString("en-US")}
          </dd>
        </div>
      ))}
    </dl>
  );
}
