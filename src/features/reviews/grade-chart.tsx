import { cn } from "cn";
import type { CSSProperties, ReactNode } from "react";
import {
  averageClear,
  averagePlace,
  chartTop,
  formatGpa,
  gradeGroups,
  gradeSummary,
  gradeTable,
  percentWords,
} from "~/core/grades";
import type { GradeCounts } from "~/core/schema";
import { RADIUS } from "~/ui/radius";

// Reviews' one chart: a column per grade, + and − beside their letter, each
// with its percentage over it, so nothing is readable only on hover. The
// average is marked where it falls between the letters, and W and Other,
// which don't count toward it, stand apart as outlines. With `everyone`, a
// tick on each column says where the whole course stands. Another filter
// moves the same columns (transforms alone), so nothing around it shifts. A
// screen reader gets a table in its place.

/** A place across the chart, or up it, as CSS wants it. */
const percent = (n: number) => `${(n * 100).toFixed(2)}%`;

/** Moves with the columns, and not at all under Reduce Motion. */
const MOVES =
  "transition-transform duration-(--dur-slow) ease-out motion-reduce:transition-none";

export function GradeChart({
  counts,
  everyone = null,
  caption,
  empty = null,
}: {
  counts: GradeCounts;
  /** The whole course's grades, to hold these up against. */
  everyone?: GradeCounts | null;
  /** What the table is of, for a screen reader: "CMSC351's grades". */
  caption: string;
  /**
   * Why there's nothing to draw, and the way back ("… didn't teach this in
   * Spring 2026"): in the plot's place, at its height, so nothing moves.
   */
  empty?: ReactNode;
}) {
  const groups = gradeGroups(counts);
  const against = everyone ? gradeGroups(everyone) : null;
  const top = chartTop(groups, ...(against ? [against] : []));
  const gpa = gradeSummary(counts).averageGpa;
  const columns = groups.flatMap((g) =>
    g.columns.map((c) => ({ ...c, apart: g.apart, letter: g.letter })),
  );
  const ticks = against?.flatMap((g) => g.columns) ?? null;
  const at = (c: { left: number; width: number }): CSSProperties => ({
    left: percent(c.left),
    width: percent(c.width),
  });
  // The last column's name grows to its left when it's wider than the
  // column, rather than past the chart's edge (and a phone's, at 200% text).
  const atEnd = (c: { left: number; width: number }): CSSProperties => ({
    right: percent(1 - c.left - c.width),
    minWidth: percent(c.width),
  });
  const place = gpa === null ? 0 : averagePlace(groups, gpa);
  /** Each column's top, or its tick's where that's higher, 0–1 of the plot. */
  const heights = columns.map(
    (c, i) => Math.max(c.share, ticks?.[i]?.share ?? 0) / top,
  );
  const clear = averageClear(
    columns.map((c, i) => ({ ...c, height: heights[i] ?? 0 })),
    place,
  );
  const table = gradeTable(counts);
  const everyoneTable = everyone ? gradeTable(everyone) : null;

  return (
    <figure data-testid="grade-bars" className="relative m-0">
      {/* Only a picture: the full-height boxes that carry the numbers reach
          over whatever is above the chart, so none of it takes a click. It's
          never narrower than a 320px phone's column at 100% text (18rem), the
          narrowest its labels clear each other at; with larger text that's
          wider than the page, so the chart scrolls in its own frame, an edge
          with more past it fading, and the page never scrolls sideways. */}
      <div aria-hidden="true" className="scroll-fade-x">
        <div className="tnum pointer-events-none min-w-72 select-none">
          <div className="relative h-54 overflow-x-clip">
            {/* The average: its words over the chart, its line down from
              them to the column it falls on, stopping clear of its number.
              The full-width box carries both to the place, and the words are
              pulled back by the same share of their own width, so they never
              run off either end. */}
            {gpa === null ? null : (
              <div
                className={cn("absolute inset-0 translate-x-(--place)", MOVES)}
                style={{ "--place": percent(place) } as CSSProperties}
              >
                <span
                  className={cn(
                    "absolute top-0 left-0 -translate-x-(--place) whitespace-nowrap text-muted text-sm",
                    MOVES,
                  )}
                >
                  <span className="font-semibold text-fg">
                    {formatGpa(gpa)}
                  </span>{" "}
                  average GPA
                </span>
                <div className="absolute top-6 bottom-0 left-0 w-px overflow-hidden">
                  {/* As tall as the plot, so a share of it is a column's
                    height, and 24px more is the number over it. */}
                  <div
                    className={cn(
                      "absolute inset-x-0 top-8 bottom-0 -translate-y-(--up)",
                      MOVES,
                    )}
                    style={
                      {
                        "--up":
                          clear === null
                            ? "0%"
                            : `calc(${percent(clear)} + var(--spacing) * 6)`,
                      } as CSSProperties
                    }
                  >
                    <span className="absolute inset-x-0 -top-full bottom-0 bg-muted" />
                  </div>
                </div>
              </div>
            )}
            {/* The plot: 56px under the box's top, for the words and the
              tallest column's number. */}
            <div className="absolute inset-x-0 top-14 bottom-0 border-hairline-strong border-b">
              <div className="absolute inset-0 overflow-hidden">
                {columns.map((c) => (
                  <div
                    key={c.key}
                    className="absolute inset-y-0 px-px"
                    style={at(c)}
                  >
                    <div
                      data-grade={c.key}
                      className={cn(
                        "h-full translate-y-(--rest)",
                        MOVES,
                        RADIUS.markTop,
                        c.apart
                          ? "border border-fg/60 border-b-0 bg-bg"
                          : c.key.length === 1
                            ? "forced-fill bg-fg/75"
                            : "forced-fill bg-fg/50",
                      )}
                      style={
                        {
                          "--rest": percent(1 - c.share / top),
                        } as CSSProperties
                      }
                    />
                  </div>
                ))}
              </div>
              {columns.map((c, i) => {
                const tick = ticks?.[i]?.share ?? null;
                return (
                  <div key={c.key} className="absolute inset-y-0" style={at(c)}>
                    {tick === null ? null : (
                      <div
                        className={cn(
                          "absolute inset-0 -translate-y-(--up)",
                          MOVES,
                        )}
                        style={{ "--up": percent(tick / top) } as CSSProperties}
                      >
                        <span className="forced-fill absolute inset-x-0 bottom-0 h-0.5 bg-fg ring-1 ring-bg" />
                      </div>
                    )}
                    <div
                      className={cn(
                        "absolute inset-0 flex -translate-y-(--up) items-end justify-center",
                        MOVES,
                      )}
                      style={
                        { "--up": percent(heights[i] ?? 0) } as CSSProperties
                      }
                    >
                      <span
                        className={cn(
                          "bg-bg px-px text-xs",
                          // Clear of the bar, or of the tick where that's higher.
                          tick !== null && tick >= c.share ? "mb-1" : "mb-0.5",
                          c.count === 0 ? "text-muted" : "text-fg",
                        )}
                      >
                        {percentWords(c)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="relative mt-1 h-10">
            {columns.map((c, i) => (
              <span
                key={c.key}
                className={cn(
                  "ident absolute top-0 text-center text-xs",
                  c.mark === c.letter ? "font-medium text-fg" : "text-muted",
                )}
                style={i === columns.length - 1 ? atEnd(c) : at(c)}
              >
                {c.mark}
              </span>
            ))}
            {/* A letter's own total, + and − in it. The rest are one column,
              whose number is already over it. */}
            {groups
              .filter((g) => g.columns.length > 1)
              .map((g) => (
                <span
                  key={g.letter}
                  className="absolute bottom-0 border-hairline-strong border-t bg-bg pt-0.5 text-center font-medium text-fg text-xs"
                  style={at(g)}
                >
                  {percentWords(g)}%
                </span>
              ))}
          </div>
        </div>
      </div>
      {empty ? (
        <div
          data-testid="grades-empty"
          className="absolute inset-x-0 top-0 flex h-54 flex-col items-center justify-center gap-3 bg-bg px-4 text-center"
        >
          {empty}
        </div>
      ) : null}
      {/* The box is what's hidden: a table won't shrink to 1px, and would
          widen the page. */}
      <div className="sr-only">
        <table>
          <caption>
            {caption}
            {gpa === null ? "" : `, ${formatGpa(gpa)} average GPA`}
          </caption>
          <thead>
            <tr>
              <th scope="col">Grade</th>
              <th scope="col">Students</th>
              <th scope="col">Share</th>
              {everyoneTable ? <th scope="col">Whole course</th> : null}
            </tr>
          </thead>
          <tbody>
            {table.map((row, i) => (
              <tr key={row.key}>
                <th scope="row">{row.key}</th>
                <td>{row.count.toLocaleString("en-US")}</td>
                <td>{row.percent}</td>
                {everyoneTable ? <td>{everyoneTable[i]?.percent}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

/**
 * "14,533 students over 29 semesters, …": what the chart is of, under it.
 * No "60% of letter grades were A or B", as Schedule says: that share leaves out W and
 * Other, and beside each letter's share of everyone it wouldn't add up.
 */
export function GradeWords({
  counts,
  children,
  ticks,
}: {
  counts: GradeCounts;
  /** After the students: "over 29 semesters, …". */
  children?: ReactNode;
  /**
   * What the ticks on the columns stand for. Null while there are none keeps
   * the line's place, so a filter moves nothing under it; leave it out where
   * there never are any.
   */
  ticks?: string | null;
}) {
  const { students } = gradeSummary(counts);
  return (
    <p className="tnum text-pretty text-muted text-sm">
      {students.toLocaleString("en-US")} student{students === 1 ? "" : "s"}{" "}
      {children}
      {ticks === undefined ? null : (
        <span className="mt-1 flex min-h-5 items-center gap-2">
          {ticks === null ? null : (
            <>
              <span
                aria-hidden="true"
                className="forced-fill h-0.5 w-4 bg-fg"
              />
              {ticks}
            </>
          )}
        </span>
      )}
    </p>
  );
}
