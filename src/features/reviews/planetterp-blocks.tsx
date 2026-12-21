import { gradesSourceWords } from "~/core/grades/source";
import type { GradeRecord, TermId } from "~/core/schema";
import { GradeChart, GradeWords } from "./grade-chart";

/** PlanetTerp's grades on an instructor's or a course's page: the chart, then what it's of, credited. */
export function GradesBlock({
  record,
  gradesThrough,
  courses,
  caption,
}: {
  record: Pick<GradeRecord, "counts" | "semesters">;
  gradesThrough: TermId | null;
  /** Summed over an instructor's courses: how many, for the credit line. */
  courses?: number;
  /** What the table is of, for a screen reader: "Grades in CMSC351". */
  caption: string;
}) {
  return (
    <div className="flex flex-col gap-3">
      <GradeChart counts={record.counts} caption={caption} />
      <GradeWords counts={record.counts}>
        {courses !== undefined && courses > 1
          ? `in ${courses} courses`
          : `over ${record.semesters} semester${record.semesters === 1 ? "" : "s"}`}
        , {gradesSourceWords(gradesThrough)}.
      </GradeWords>
    </div>
  );
}
