import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { type ReactNode, useId } from "react";
import { PanelNote } from "~/components/panel";
import { termLabel } from "~/core/catalog/terms";
import { formatGpa, gradeGroups, percentWords } from "~/core/grades";
import {
  COMPARE_ORDERS,
  type CourseInstructorRow,
  compareInstructors,
  historyInstructorSlug,
  instructorRating,
  instructorSlug,
} from "~/core/reviews";
import type { CompareOrder, CourseCode, GradeCounts } from "~/core/schema";
import { Button } from "~/ui/button";
import { ListRow, ROW_COVER, RowList } from "~/ui/list-row";
import { PageSection } from "~/ui/page-section";
import { RADIUS } from "~/ui/radius";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/ui/select";
import { WithTooltip } from "~/ui/tooltip";
import { PAGE_NOTE } from "./frame";
import { CombinedRatingBadge } from "./rating";
import {
  useReviewsPageSearch,
  useSearchParam,
  useShowAll,
} from "./search-param";
import { useReviewsRoutes } from "./site";

// "Who should I take this with?" (owner, 2026-12-23: Reviews as "the new
// canonical thing"), the question a course's page is opened to answer, so
// it's the page's first part: everyone who teaches it next, then everyone
// who has, a row each, with the three things you'd weigh side by side: what
// students rated them, the average GPA in this course, and how its grades
// fell. A row opens their page in this course.

/** Instructors listed before "Show all": this term's always show. */
const BEFORE_SHOWN = 5;

const ORDER_WORDS: Record<CompareOrder, string> = {
  reviewed: "Most reviewed",
  rating: "Highest rated",
  gpa: "Highest GPA",
};

export function InstructorCompare({
  code,
  term,
  rows,
}: {
  code: CourseCode;
  /** The term the scheduler's on, when it has the course. */
  term: string | null;
  rows: readonly CourseInstructorRow[];
}) {
  const order = useReviewsPageSearch().by ?? "reviewed";
  const setOrder = useSearchParam("by");
  const { all, showAll, ref } = useShowAll<HTMLDivElement>();
  const id = useId();
  const { teaching, before } = compareInstructors(rows, order);
  const shown =
    all || before.length <= BEFORE_SHOWN + 1
      ? before
      : before.slice(0, BEFORE_SHOWN);
  return (
    <PageSection
      size="reading"
      title="Instructors"
      aside={
        rows.length > 2 ? (
          <>
            <label htmlFor={id} className="sr-only">
              Sort instructors
            </label>
            <Select
              value={order}
              onValueChange={(next) => {
                const picked = COMPARE_ORDERS.find((o) => o === next);
                if (picked)
                  setOrder(picked === "reviewed" ? undefined : picked);
              }}
            >
              <SelectTrigger id={id} className="w-40 max-w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="end">
                {COMPARE_ORDERS.map((o) => (
                  <SelectItem key={o} value={o}>
                    {ORDER_WORDS[o]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </>
        ) : undefined
      }
    >
      {rows.length === 0 ? (
        <PanelNote className={PAGE_NOTE}>
          We don't know who's taught {code} yet.
        </PanelNote>
      ) : (
        <div ref={ref} className="flex flex-col gap-4">
          {teaching.length > 0 ? (
            <Group
              title={term ? `Teaching in ${term}` : "Teaching now"}
              columns
              rows={teaching}
              code={code}
            />
          ) : null}
          {before.length > 0 ? (
            <Group
              title={teaching.length > 0 ? "Taught it before" : "Taught it"}
              columns={teaching.length === 0}
              rows={shown}
              code={code}
            />
          ) : null}
          {shown.length < before.length ? (
            <Button
              variant="outline"
              className="w-fit"
              onClick={() => showAll(teaching.length + shown.length)}
            >
              Show {before.length - shown.length} more
            </Button>
          ) : null}
          {rows.some((r) => r.gpa !== null) ? (
            <p className="text-muted text-sm">
              Ratings are from every course they teach. GPAs and grades are from{" "}
              <span className="ident">{code}</span>.
            </p>
          ) : null}
        </div>
      )}
    </PageSection>
  );
}

/**
 * Whose page a row opens: theirs, or, when PlanetTerp doesn't know them, our
 * own of what they taught (owner, 2026-09-30: every row is clickable).
 */
export const rowSlug = (row: CourseInstructorRow): string =>
  row.id ? instructorSlug(row.id) : historyInstructorSlug(row.name);

/** The three columns every row keeps, so numbers line up down the page. */
const RATING = "sm:w-28";
const GPA = "w-12 max-sm:hidden";
const GRADES = "w-32 max-md:hidden";

function Group({
  title,
  columns,
  rows,
  code,
}: {
  title: string;
  /** Heads the columns: the first group's line. */
  columns: boolean;
  rows: readonly CourseInstructorRow[];
  code: CourseCode;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline gap-3">
        <h3 id={id} className="emph-heading min-w-0 flex-1 text-sm">
          {title}
        </h3>
        {columns ? (
          <div
            aria-hidden="true"
            className="flex shrink-0 gap-4 text-right text-muted text-xs"
          >
            <span className={RATING}>Rating</span>
            <span className={GPA}>GPA</span>
            <GradeStripEnds className={GRADES} />
          </div>
        ) : null}
      </div>
      <RowList as="ul" aria-labelledby={id} edge="column">
        {rows.map((row) => (
          <Row key={row.id ?? row.name} row={row} code={code} />
        ))}
      </RowList>
    </div>
  );
}

function Row({ row, code }: { row: CourseInstructorRow; code: CourseCode }) {
  const routes = useReviewsRoutes();
  const rating = instructorRating(row);
  const last =
    !row.teaching && row.lastTermId ? termLabel(row.lastTermId) : null;
  return (
    <ListRow
      as="li"
      className="hover:bg-hover"
      secondary={
        // One line, or none: this term's rows say it in their heading. A
        // phone's has the GPA, which has no column there.
        last || row.gpa !== null ? (
          <span className={cn(!last && "sm:hidden")}>
            {last}
            {row.gpa !== null ? (
              <span className="tnum sm:hidden">
                {last ? " · " : null}GPA {formatGpa(row.gpa)}
              </span>
            ) : null}
          </span>
        ) : undefined
      }
      trail={
        <span className="flex items-center gap-4">
          <span className={RATING}>
            <CombinedRatingBadge combined={rating} />
          </span>
          <span className={GPA}>
            {row.gpa === null ? (
              <Nothing>No grades yet</Nothing>
            ) : (
              <>
                <span className="sr-only">average GPA </span>
                {formatGpa(row.gpa)}
              </>
            )}
          </span>
          <span className={GRADES}>
            {row.grades && row.gpa !== null ? (
              <GradeStrip counts={row.grades} />
            ) : null}
          </span>
        </span>
      }
    >
      <Link
        to={routes.page}
        params={{ slug: rowSlug(row) }}
        search={{ course: code }}
        // Whole at any text size: who it is matters more than a line.
        className={cn(ROW_COVER, "block text-pretty break-words font-medium")}
      >
        {row.name}
      </Link>
    </ListRow>
  );
}

/** A column with nothing in it: a dash to the eye, words to a screen reader. */
function Nothing({ children }: { children: ReactNode }) {
  return (
    <>
      <span aria-hidden="true" className="text-faint">
        –
      </span>
      <span className="sr-only">{children}</span>
    </>
  );
}

const STRIP_FILL = [
  "bg-fg/80",
  "bg-fg/55",
  "bg-fg/35",
  "bg-fg/20",
  "bg-fg/10",
] as const;

/** Heads a column of strips: which end is which. */
export function GradeStripEnds({ className }: { className: string }) {
  return (
    <span className={cn("flex justify-between", className)}>
      <span>A</span>
      <span>F</span>
    </span>
  );
}

/**
 * A to F in one bar, darkest first: how someone's grades fell, small enough
 * to run down a list and compare. The numbers are in its tooltip, and in
 * full on the page it leads to.
 */
export function GradeStrip({ counts }: { counts: GradeCounts }) {
  const groups = gradeGroups(counts);
  const words = groups
    .filter((g) => g.letter !== "Other" && g.count > 0)
    .map((g) => `${percentWords(g)}% ${g.letter}`)
    .join(", ");
  const letters = groups.filter((g) => !g.apart);
  return (
    <WithTooltip label={words}>
      <span
        // Over the row's link, for its own tooltip; a press goes through.
        className="relative z-10 flex h-6 items-center"
      >
        <span className="sr-only">{words}</span>
        <span
          aria-hidden="true"
          className={cn("flex h-2 w-full gap-px overflow-hidden", RADIUS.mark)}
        >
          {letters.map((g, i) => (
            <span
              key={g.letter}
              className={cn("forced-fill h-full min-w-0", STRIP_FILL[i])}
              style={{ flexGrow: g.count, flexBasis: 0 }}
            />
          ))}
        </span>
      </span>
    </WithTooltip>
  );
}
