import { useMemo } from "react";
import { OfferingStrip, stripSpan } from "~/components/offering-strip";
import { termLabel } from "~/core/catalog/terms";
import {
  offeredTermsIn,
  offeringLine,
  offeringRecord,
  offeringStrip,
  offeringSummary,
  type StripCell,
} from "~/core/history/offering-pattern";
import type { CourseCode, Term, TermId } from "~/core/schema";
import { useOfferingHistory } from "~/state/offerings";
import { WithTooltip } from "~/ui/tooltip";

// "Usually offered" in course details (docs/decisions.md, "Offering
// patterns from the history"): a fact row like Prerequisite and
// Restriction, always there once the history is in, for a course that runs
// every semester too ("Fall and spring"), and plainly "Not enough history
// to tell" when that's the case (the owner, 2026-10-05). Its strip shows
// the eight years at a glance; its tooltip counts them.

/**
 * A course's offering pattern as course details shows it, from its
 * department's history and its cross-listings'; null until that's in.
 * `inTerm` says the term's catalog has it, a fact the history may not
 * have caught up with. `terms` is the term list, as the product on screen
 * has it (Schedule's catalog store, Four-year's query), so this reads no
 * store of its own. Four-year adds what its course index knows (`also`:
 * every term that listed the course) and asks what comes after the
 * semester you're planning (`after`), which can be past what Testudo lists.
 */
export function useCourseOffering(
  codes: readonly CourseCode[],
  termId: TermId,
  inTerm: boolean,
  terms: readonly Term[] | null,
  { after, also = NONE }: { after?: TermId; also?: readonly TermId[] } = {},
) {
  const key = codes.join(",");
  const stableCodes = useMemo(() => key.split(","), [key]);
  const history = useOfferingHistory(
    useMemo(() => stableCodes.map((c) => c.slice(0, 4)), [stableCodes]),
  );
  return useMemo(() => {
    if (!history || !terms || terms.length === 0) return null;
    const now = terms.reduce((a, t) => (t.id > a ? t.id : a), termId);
    const active = terms.filter((t) => t.status === "active");
    const listed = new Set(active.map((t) => t.id));
    const offered = offeredTermsIn(history.depts, stableCodes);
    const recorded = new Set(history.recorded);
    for (const id of also) {
      offered.add(id);
      recorded.add(id);
    }
    if (inTerm) {
      offered.add(termId);
      recorded.add(termId);
    }
    const summary = offeringSummary({ offered, recorded, now });
    const line = offeringLine(summary, after ?? termId, listed, offered);
    const cells = offeringStrip({ offered, recorded, now });
    const title =
      history.depts
        .get(stableCodes[0]?.slice(0, 4) ?? "")
        ?.courses.find((c) => c.code === stableCodes[0])?.title ?? null;
    /** A later term Testudo lists that has it: where "Open" goes. */
    const listedNext: Term | null =
      line.next && !line.next.likely
        ? (active.find((t) => t.id === line.next?.termId) ?? null)
        : null;
    return {
      line,
      summary,
      cells,
      record: offeringRecord(summary),
      title,
      listedNext,
    };
  }, [history, terms, stableCodes, termId, inTerm, after, also]);
}

const NONE: readonly TermId[] = [];

export type CourseOffering = NonNullable<ReturnType<typeof useCourseOffering>>;

/**
 * Whether the strip shows something the words don't: a course that ran in
 * some semesters on record and not in others. Every square filled says
 * "Fall and spring" again, louder than any fact above it; every one dashed
 * says "Not enough history to tell".
 */
export function stripShowsAPattern(cells: readonly StripCell[]): boolean {
  return (
    cells.some((c) => c.state === "offered") &&
    cells.some((c) => c.state === "not-offered")
  );
}

/**
 * "Usually offered  Spring only · Next likely Spring 2028", with the strip
 * under it when it has a pattern to show: the same weight as the other
 * facts. The words are always there (the owner, 2026-10-05).
 */
export function UsuallyOffered({ offering }: { offering: CourseOffering }) {
  const { line, record, cells, summary } = offering;
  // Under "Not enough history to tell" the squares only look like a pattern
  // (or, hollow in dark mode, like missing glyphs). A new course's and a
  // stopped one's still say something: when it started, when it ended.
  const { kind } = summary.pattern;
  const vague =
    kind === "no-history" ||
    (summary.confidence === "low" && kind !== "new" && kind !== "discontinued");
  const strip = !vague && stripShowsAPattern(cells);
  const span = strip ? stripSpan(cells) : null;
  const counted =
    record ??
    (offering.summary.pattern.kind === "summer-or-winter"
      ? "Offered mostly in summer or winter terms."
      : "Too few fall and spring semesters on record to tell.");
  // A card, not one long line: three sentences would run across the
  // calendar and cover the facts above.
  const card = (
    <div className="mt-1 space-y-1 text-muted">
      {span ? (
        <p>{span}: filled ran, hollow didn't, dashed isn't on record.</p>
      ) : null}
      <p>A pattern from past semesters, not a promise.</p>
    </div>
  );
  return (
    <WithTooltip label={counted} card={card}>
      <div data-testid="usually-offered">
        <p>
          <span className="font-medium text-fg">Usually offered</span>{" "}
          <span className="text-muted">
            {line.words}
            {line.next
              ? ` · ${line.next.likely ? "Next likely" : "Next"} ${termLabel(line.next.termId)}`
              : null}
          </span>
        </p>
        {strip ? (
          <OfferingStrip
            className="mt-1 flex"
            cells={cells}
            label={record ?? "When it was offered, fall and spring"}
          />
        ) : null}
      </div>
    </WithTooltip>
  );
}
