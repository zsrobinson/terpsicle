import { cn } from "cn";
import {
  type ReactNode,
  type RefCallback,
  useLayoutEffect,
  useState,
} from "react";
import { OfferingStrip } from "~/components/offering-strip";
import { termLabel } from "~/core/catalog/terms";
import { formatGpa, gradeSummary } from "~/core/grades";
import type { PlanetTerpDept } from "~/core/schema";
import { sectionKey } from "~/core/schema";
import { courseSeatTotals, type SeatsMap } from "~/core/seats";
import { DENSE_CARD_SURFACE } from "~/ui/card";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import type { DetailsCourse } from "./header";
import { type CourseOffering, stripShowsAPattern } from "./offering";
import { factsStack } from "./wrap-together";

// The three facts that decide most choices, side by side on one card at the
// top of course details (Round 5, 19C): when it's offered, how it's graded,
// and how many seats are left. Each says where it's from in its tooltip, and
// the card's foot says when the seat counts are from (docs/ACCURACY.md).
// Each product hands it that foot, since each knows its seats' time its
// own way.

export function CourseFacts({
  course,
  offering,
  planetTerp,
  ptLoading,
  seats,
  foot,
  strip: always = false,
}: {
  course: DetailsCourse;
  offering: CourseOffering | null;
  planetTerp: PlanetTerpDept | null;
  ptLoading: boolean;
  seats: SeatsMap | null;
  /** Under the facts while there are sections: when the seats are from. */
  foot?: ReactNode;
  /**
   * Draw the offering strip whenever the history gives one, not only when
   * it shows a pattern: in Four-year, when a course runs leads (§2.6).
   */
  strip?: boolean;
}) {
  const grades = planetTerp?.courses[course.code]?.all ?? null;
  const gpa = grades ? gradeSummary(grades.counts).averageGpa : null;
  const sections = course.sections ?? [];
  const totals = courseSeatTotals(
    seats,
    sections.map((s) => sectionKey(course.code, s.code)),
  );
  const n = sections.length;
  // As "Usually offered" had it: no squares under "Not enough history to
  // tell", where they'd only look like a pattern.
  const kind = offering?.summary.pattern.kind;
  const vague =
    kind === "no-history" ||
    (offering?.summary.confidence === "low" &&
      kind !== "new" &&
      kind !== "discontinued");
  const strip =
    offering !== null &&
    !vague &&
    (always || stripShowsAPattern(offering.cells));

  const layout = useFactsLayout();
  return (
    <div
      ref={layout}
      className={cn(DENSE_CARD_SURFACE, "group/facts mt-3 overflow-hidden")}
      data-testid="course-facts"
      // Its facts' tooltips may sit just under it, clear of the course's
      // actions above and the links in its foot (docs/RULES.md, K3).
      data-tooltip-area=""
    >
      {/* Side by side, labels on one shared row and values on the next
          (each fact a subgrid), where every fact's words fit its column on
          one line each. Where any one wouldn't ("Fall and / spring" in a
          109px column, at the 360px sidebar), every fact takes a row of its
          own, its label beside its value: the card decides once, so no fact
          wraps beside whole ones (docs/RULES.md, R-E; review round 9). */}
      <dl
        className={cn(
          "grid grid-cols-3 divide-x divide-fg/5 dark:divide-fg/10",
          "group-data-[facts=rows]/facts:grid-cols-[auto_1fr] group-data-[facts=rows]/facts:divide-x-0 group-data-[facts=rows]/facts:divide-y",
        )}
      >
        <Fact
          label="Offered"
          tip={
            offering
              ? (offering.record ??
                "A pattern from past semesters, not a promise")
              : "Loading when it's usually offered"
          }
          value={offering ? offering.line.words : null}
          sub={
            offering?.line.next
              ? `${offering.line.next.likely ? "Next likely" : "Next"} ${termLabel(offering.line.next.termId)}`
              : null
          }
          testId="usually-offered"
        >
          {strip && offering ? (
            <OfferingStrip
              className="mt-1.5 flex"
              cells={offering.cells}
              label={offering.record ?? "When it was offered, fall and spring"}
            />
          ) : null}
        </Fact>
        <Fact
          // Short enough to sit on one line beside "Offered" and "Open
          // seats" at the narrowest sidebar: neighbours wrap together or
          // none do (docs/RULES.md, R-E).
          label="Avg GPA"
          // One line, so it fits under the card, above the description.
          tip={
            gpa !== null
              ? "PlanetTerp's average of every grade, all instructors"
              : `PlanetTerp has no grades for ${course.code} yet`
          }
          value={ptLoading ? null : gpa !== null ? formatGpa(gpa) : "None yet"}
          sub={gpa !== null ? "from PlanetTerp" : null}
          testId="average-gpa"
        />
        <Fact
          label="Open seats"
          tip={
            totals
              ? `Testudo's open seats, added up over ${totals.sections} of ${n} ${n === 1 ? "section" : "sections"}`
              : "Testudo shows no seat counts for this course"
          }
          value={totals ? String(totals.open) : n === 0 ? "None" : "—"}
          sub={
            totals
              ? `of ${totals.total} in ${n} ${n === 1 ? "section" : "sections"}`
              : null
          }
          tone={totals && totals.open === 0 ? "text-error" : undefined}
          testId="open-seats"
        />
      </dl>
      {n > 0 && foot ? (
        <div className="border-fg/5 border-t dark:border-fg/10">{foot}</div>
      ) : null}
    </div>
  );
}

function Fact({
  label,
  value,
  sub,
  tip,
  tone,
  testId,
  children,
}: {
  label: string;
  /** Null while it loads. */
  value: string | null;
  sub: string | null;
  tip: string;
  tone?: string;
  testId: string;
  children?: ReactNode;
}) {
  return (
    <WithTooltip label={tip}>
      <div
        // biome-ignore lint/a11y/noNoninteractiveTabindex: the tooltip needs a focus stop
        tabIndex={0}
        className={cn(
          "row-span-2 grid min-w-0 grid-rows-subgrid px-3 py-3 outline-none focus-visible:bg-hover",
          // A row of its own: its label in the card's first column, its
          // value and sub beside it.
          "group-data-[facts=rows]/facts:col-span-2 group-data-[facts=rows]/facts:row-span-1 group-data-[facts=rows]/facts:grid-cols-subgrid group-data-[facts=rows]/facts:grid-rows-none group-data-[facts=rows]/facts:items-baseline group-data-[facts=rows]/facts:gap-x-4 group-data-[facts=rows]/facts:py-2",
        )}
        data-testid={testId}
      >
        {/* Wraps when the card is narrow, never cut short ("Average G…"
            over a whole value; docs/RULES.md, L4). */}
        <dt data-fact-words="" className="emph-meta text-balance">
          {label}
        </dt>
        {/* In a row, the sub follows its value on the line ("2.67 from
            PlanetTerp"), so the card is no taller than three columns. */}
        <dd className="mt-0.5 min-w-0 group-data-[facts=rows]/facts:mt-0 group-data-[facts=rows]/facts:flex group-data-[facts=rows]/facts:flex-wrap group-data-[facts=rows]/facts:items-baseline group-data-[facts=rows]/facts:gap-x-1.5">
          {value === null ? (
            // The value's own line (`text-sm leading-5`), with a figure
            // unseen for its baseline: a row of the card is the height it
            // will be, and its label sits where it will (review round 10:
            // each row shrank 2-4px as its value came).
            <span
              aria-hidden="true"
              className="emph-label relative block text-sm leading-5"
            >
              <span className="invisible">0</span>
              <Skeleton className="absolute inset-y-0.75 left-0 w-12" />
            </span>
          ) : (
            <span
              data-fact-words=""
              className={cn(
                "emph-label block text-balance text-sm leading-5",
                tone,
              )}
            >
              {value}
            </span>
          )}
          {sub ? (
            <span
              data-fact-words=""
              className="emph-meta block leading-4 group-data-[facts=rows]/facts:whitespace-nowrap"
            >
              {sub}
            </span>
          ) : null}
          {children ? (
            <div className="group-data-[facts=rows]/facts:basis-full">
              {children}
            </div>
          ) : null}
        </dd>
      </div>
    </WithTooltip>
  );
}

/**
 * Sets the card's `data-facts`: "columns" while every fact's words fit its
 * third of the card on one line each, "rows" otherwise, measured again as
 * the card or its words change size (the web font arriving widens them).
 */
function useFactsLayout(): RefCallback<HTMLElement> {
  const [card, setCard] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!card) return;
    const measure = () => {
      const list = card.querySelector("dl");
      if (!list) return;
      card.setAttribute(
        "data-facts",
        factsStack(list, [
          ...list.querySelectorAll<HTMLElement>("[data-fact-words]"),
        ])
          ? "rows"
          : "columns",
      );
    };
    measure();
    const watch =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(measure)
        : null;
    watch?.observe(card);
    // New words (a value arriving in place of its skeleton) are measured
    // as they come.
    const changes =
      typeof MutationObserver !== "undefined"
        ? new MutationObserver(measure)
        : null;
    const list = card.querySelector("dl");
    if (list)
      changes?.observe(list, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    const fonts = typeof document !== "undefined" ? document.fonts : undefined;
    fonts?.addEventListener("loadingdone", measure);
    void fonts?.ready.then(measure);
    return () => {
      watch?.disconnect();
      changes?.disconnect();
      fonts?.removeEventListener("loadingdone", measure);
    };
  }, [card]);
  return setCard;
}
