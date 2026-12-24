import { cn } from "cn";
import { ArrowDown } from "lucide-react";
import type { ReactNode } from "react";
import { OfferingStrip } from "~/components/offering-strip";
import { termLabel } from "~/core/catalog/terms";
import { formatGpa, gradeSummary } from "~/core/grades";
import type { CourseCode, PlanetTerpDept } from "~/core/schema";
import { sectionKey } from "~/core/schema";
import { courseSeatTotals, type SeatsMap } from "~/core/seats";
import { TONE_TEXT } from "~/lib/emphasis";
import { Button } from "~/ui/button";
import { RADIUS } from "~/ui/radius";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import type { DetailsCourse } from "./header";
import { type CourseOffering, stripShowsAPattern } from "./offering";
import { genEdGroupWords, genEdLabel } from "./words";

// What most choices turn on, one fact to a row: its gen-eds, when it's offered,
// how it's graded and how many seats are left. A tooltip says where each is
// from; the line under them says when Testudo's are from (docs/ACCURACY.md).
// Each product hands it that line, since each knows its seats' time its own
// way.

export function CourseFacts({
  course,
  offering,
  planetTerp,
  ptLoading,
  ptFailed,
  seats,
  seatsTerm,
  foot,
  strip: always = false,
  onSections,
  onOpenCourse,
}: {
  course: DetailsCourse;
  offering: CourseOffering | null;
  planetTerp: PlanetTerpDept | null;
  ptLoading: boolean;
  /** The department's PlanetTerp file didn't load: say so, not "None yet". */
  ptFailed: boolean;
  seats: SeatsMap | null;
  /**
   * The term the seats are for, named beside them where the page has no
   * term of its own (Plan).
   */
  seatsTerm?: string | undefined;
  /** Under the facts while there are sections: when the seats are from. */
  foot?: ReactNode;
  /**
   * Draw the offering strip whenever the history gives one, not only when
   * it shows a pattern: in Plan, when a course runs leads.
   */
  strip?: boolean;
  /** Goes to the section list, where the product lists sections under the facts. */
  onSections?: () => void;
  /** A cross-listed course, in the same product's details. */
  onOpenCourse: (code: CourseCode) => void;
}) {
  const grades = planetTerp?.courses[course.code]?.all ?? null;
  const gpa = grades ? gradeSummary(grades.counts).averageGpa : null;
  const sections = course.sections ?? [];
  const totals = courseSeatTotals(
    seats,
    sections.map((s) => sectionKey(course.code, s.code)),
  );
  const n = sections.length;
  const count = `${n} ${n === 1 ? "section" : "sections"}`;
  // No squares under "Not enough history to tell", where they'd only look
  // like a pattern.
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

  return (
    <div className="mt-4" data-testid="course-facts">
      <dl>
        {course.genEds.length > 0 ? (
          <Fact label="Gen-eds">
            {course.genEds.map((group) => (
              <div key={genEdGroupWords(group)}>
                <span className="ident">{genEdGroupWords(group)}</span>{" "}
                <Sub>{group.map((o) => genEdLabel(o.code)).join(" or ")}</Sub>
              </div>
            ))}
          </Fact>
        ) : null}
        <Fact
          label="Offered"
          tip={
            offering
              ? (offering.record ??
                "A pattern from past semesters, not a promise")
              : "Loading when it's usually offered"
          }
          loading={offering === null}
          testId="usually-offered"
        >
          {offering?.line.words}
          {offering?.line.next ? (
            <>
              {" "}
              <Sub>
                {offering.line.next.likely ? "Next likely" : "Next"}{" "}
                {termLabel(offering.line.next.termId)}
              </Sub>
            </>
          ) : null}
          {strip && offering ? (
            <OfferingStrip
              className="mt-1.5 mb-1"
              cells={offering.cells}
              label={offering.record ?? "When it was offered, fall and spring"}
            />
          ) : null}
        </Fact>
        <Fact
          label="Avg GPA"
          tip={
            gpa !== null
              ? "PlanetTerp's average of every grade, all instructors"
              : ptFailed
                ? "PlanetTerp's grades didn't load"
                : `PlanetTerp has no grades for ${course.code} yet`
          }
          loading={ptLoading}
          testId="average-gpa"
        >
          {gpa !== null ? (
            <>
              <span className="tnum">{formatGpa(gpa)}</span>{" "}
              <Sub>from PlanetTerp</Sub>
            </>
          ) : ptFailed ? (
            <span className="text-muted">Couldn't load</span>
          ) : (
            "None yet"
          )}
        </Fact>
        <Fact
          label="Open seats"
          tip={
            totals
              ? `Testudo's open seats, added up over ${totals.sections} of ${count}`
              : "Testudo shows no seat counts for this course"
          }
          testId="open-seats"
        >
          {totals ? (
            <>
              <span className={cn("tnum", totals.open === 0 && TONE_TEXT.warn)}>
                {totals.open}
              </span>{" "}
              <Sub>
                of {totals.total} in{" "}
                {/* A phone's list starts a screen down. The desktop sidebar's
                    is nearer, and the facts' tooltips would cover a button. */}
                {onSections ? (
                  <span className="max-md:hidden">{count}</span>
                ) : null}
                {onSections ? (
                  <Button
                    variant="link"
                    size="xs"
                    // Words in a line, so the row keeps its height; the
                    // finger still gets the size's 44px.
                    className="min-h-0 gap-0.5 p-0 max-md:min-h-0 md:hidden"
                    onClick={onSections}
                  >
                    <span>
                      <span className="sr-only">Jump to </span>
                      {count}
                    </span>
                    <ArrowDown aria-hidden="true" />
                  </Button>
                ) : (
                  count
                )}
                {seatsTerm ? `, ${seatsTerm}` : null}
              </Sub>
            </>
          ) : n === 0 ? (
            "None"
          ) : (
            "—"
          )}
        </Fact>
        {course.crossListings.length > 0 ? (
          <Fact label="Also listed as">
            <span className="flex flex-wrap gap-x-2">
              {course.crossListings.map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => onOpenCourse(code)}
                  className="ident underline decoration-hairline-strong underline-offset-4 transition-colors hover:decoration-fg"
                >
                  {code}
                </button>
              ))}
            </span>
          </Fact>
        ) : null}
        {course.gradingMethods && course.gradingMethods.length > 0 ? (
          <Fact label="Grading">{course.gradingMethods.join(", ")}</Fact>
        ) : null}
      </dl>
      {n > 0 ? foot : null}
    </div>
  );
}

/** The words after a fact's value: how much of what, and whose. */
export function Sub({ children }: { children: ReactNode }) {
  return <span className="tnum text-muted text-xs">{children}</span>;
}

/** One fact: its label in a fixed column, its value beside it on one baseline. Inside a `dl`. */
export function Fact({
  label,
  tip,
  loading = false,
  testId,
  children,
}: {
  label: string;
  /** Where the value is from; with it, the row is a stop for the keyboard. */
  tip?: string;
  loading?: boolean;
  testId?: string;
  children: ReactNode;
}) {
  const row = (
    <div
      tabIndex={tip ? 0 : undefined}
      className={cn(
        "grid grid-cols-[6rem_minmax(0,1fr)] items-baseline gap-x-2 py-1",
        RADIUS.mark,
      )}
      data-testid={testId}
    >
      <dt className="text-muted text-xs">{label}</dt>
      <dd className="min-w-0 text-sm">
        {loading ? (
          // The value's own line, with an unseen figure for its baseline.
          <span aria-hidden="true" className="relative block">
            <span className="invisible">0</span>
            <Skeleton className="absolute inset-y-1 left-0 w-24" />
          </span>
        ) : (
          children
        )}
      </dd>
    </div>
  );
  return tip ? <WithTooltip label={tip}>{row}</WithTooltip> : row;
}
