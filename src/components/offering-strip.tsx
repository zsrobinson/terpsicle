import { cn } from "cn";
import { shortTermName, termLabel } from "~/core/catalog/terms";
import type { StripCell } from "~/core/history/offering-pattern";
import { RADIUS } from "~/ui/radius";

// An offering pattern at a glance (docs/decisions.md, "Offering patterns
// from the history"): a course's falls and springs over the window, a
// school year to a pair, filled where it ran, hollow where it didn't, and
// dashed where the history has no record (unknown, not "not offered"). Its
// first and last terms are named under its ends, as a chart's axis is, so it
// reads without a legend. Every mark is 3:1 on every surface (`control-line`
// for the hollow ones), and one it ran is filled, a step stronger. No color:
// it's information, in Plan's problems and both products' course details.

/** Fall then spring, one pair per school year, oldest first. */
function pairs(cells: readonly StripCell[]): StripCell[][] {
  const out: StripCell[][] = [];
  for (const cell of cells) {
    const last = out.at(-1);
    if (cell.termId.endsWith("01") && last && last.length === 1)
      last.push(cell);
    else out.push([cell]);
  }
  return out;
}

export function OfferingStrip({
  cells,
  label,
  className,
}: {
  cells: readonly StripCell[];
  /** What it shows in words, for screen readers. */
  label: string;
  className?: string;
}) {
  const first = cells[0];
  const last = cells.at(-1);
  const name = (cell: StripCell) => shortTermName(termLabel(cell.termId));
  return (
    <span
      role="img"
      aria-label={label}
      className={cn("inline-flex max-w-full flex-col gap-1", className)}
    >
      <span aria-hidden="true" className="flex items-center gap-1">
        {pairs(cells).map((pair) => (
          <span key={pair[0]?.termId} className="inline-flex gap-px">
            {pair.map((cell) => (
              <span
                key={cell.termId}
                data-ran={cell.state}
                title={`${termLabel(cell.termId)}: ${
                  cell.state === "offered"
                    ? "offered"
                    : cell.state === "not-offered"
                      ? "not offered"
                      : "not on record"
                }`}
                className={cn(
                  "block size-2.5 border",
                  // A year is one mark split in two, so only its ends round.
                  cell.termId.endsWith("01")
                    ? RADIUS.markRight
                    : RADIUS.markLeft,
                  cell.state === "offered" && "border-transparent bg-muted",
                  cell.state === "not-offered" && "border-control-line",
                  cell.state === "not-on-record" &&
                    "border-control-line border-dashed",
                )}
              />
            ))}
          </span>
        ))}
      </span>
      {first && last ? (
        <span
          aria-hidden="true"
          className="flex justify-between gap-2 whitespace-nowrap text-muted text-xs"
        >
          <span>{name(first)}</span>
          {last === first ? null : <span>{name(last)}</span>}
        </span>
      ) : null}
    </span>
  );
}

/** "Fall 2018 to Spring 2027": the strip's span, for the words beside it. */
export function stripSpan(cells: readonly StripCell[]): string | null {
  const first = cells[0];
  const last = cells.at(-1);
  if (!first || !last) return null;
  return `${termLabel(first.termId)} to ${termLabel(last.termId)}`;
}
