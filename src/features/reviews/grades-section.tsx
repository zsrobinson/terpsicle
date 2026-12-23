import type { ReactNode } from "react";
import { PanelNote } from "~/components/panel";
import { termLabel } from "~/core/catalog/terms";
import { gradesSourceWords } from "~/core/grades/source";
import { gradesInTerm, gradeTerms, type TermGrades } from "~/core/reviews";
import type { GradeCounts, GradeRecord, TermId } from "~/core/schema";
import { PageSection } from "~/ui/page-section";
import { PAGE_NOTE } from "./frame";
import { GradeChart, GradeWords } from "./grade-chart";
import { TermFilter } from "./reviews-section";

// Grades on every Reviews page: PlanetTerp's, the one chart (./grade-chart),
// then what it's of, credited. Where they're known a term at a time, a
// picker beside the title shows one term's (`?term=`), held up against the
// rest by the ticks on the columns.

export function GradesSection({
  title = "Grades",
  record,
  everyone = null,
  everyoneWords,
  byTerm = [],
  term = null,
  of,
  gradesThrough,
  caption,
  none,
  children,
}: {
  title?: ReactNode;
  /** Null: there are none, and the section says so. */
  record: Pick<GradeRecord, "counts" | "semesters"> | null;
  /** The course's, to hold an instructor's up against. */
  everyone?: GradeCounts | null;
  /** What `everyone`'s ticks are: "Everyone in CMSC351". */
  everyoneWords?: string;
  byTerm?: readonly TermGrades[];
  /** `?term=`; ignored when there are no grades from it. */
  term?: TermId | null;
  /** What they're of, when it isn't semesters: "in 4 courses". */
  of?: string;
  gradesThrough: TermId | null;
  /** What the table is of, for a screen reader: "Grades in CMSC351". */
  caption: string;
  none: ReactNode;
  /** Under the chart. */
  children?: ReactNode;
}) {
  const terms = gradeTerms(byTerm);
  const inTerm = term ? gradesInTerm(byTerm, term) : null;
  const counts = inTerm ?? record?.counts;
  // One term of a course is held up against all of them.
  const against = everyone ?? (inTerm ? (record?.counts ?? null) : null);
  const ticks = everyone ? everyoneWords : inTerm ? "All terms" : null;
  return (
    <PageSection
      size="reading"
      title={title}
      aside={
        terms.length > 1 ? (
          <TermFilter term={inTerm ? term : null} terms={terms} />
        ) : undefined
      }
    >
      {counts ? (
        <div className="flex flex-col gap-3">
          <GradeChart counts={counts} everyone={against} caption={caption} />
          <GradeWords
            counts={counts}
            ticks={against || terms.length > 1 ? ticks : undefined}
          >
            {inTerm && term
              ? `in ${termLabel(term)}, from PlanetTerp.`
              : `${of ?? overSemesters(record?.semesters ?? 0)}, ${gradesSourceWords(gradesThrough)}.`}
          </GradeWords>
        </div>
      ) : (
        <PanelNote className={PAGE_NOTE}>{none}</PanelNote>
      )}
      {children}
    </PageSection>
  );
}

const overSemesters = (n: number) => `over ${n} semester${n === 1 ? "" : "s"}`;
