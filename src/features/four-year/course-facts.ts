import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { pickTerm } from "~/core/catalog/terms";
import { isSemester, previousSemester } from "~/core/four-year/terms";
import type { Course, CourseIndexEntry, Term } from "~/core/schema";
import type { FourYearTerm } from "~/core/schema/four-year";
import type { SeatsMap } from "~/core/seats";
import { useCourseOffering } from "~/features/course-details/offering";
import { useInstructors } from "~/state/planetterp";
import {
  deptChunkQuery,
  manifestQuery,
  seatsQuery,
  termsQuery,
} from "~/state/query/catalog";
import { usePublishedSource } from "~/state/query/published";

// What Four-year's course details show beyond the course index (docs/
// PRODUCT-MODEL.md §2.6): the facts card's when it runs, average GPA and
// open seats, the description and PlanetTerp's grades. Read through the
// published queries, as Home and Chat read them, never the scheduler's
// stores: Plan doesn't load them (scripts/check-bundle.ts). The catalog's
// facts are from the semester you're planning when Testudo lists it, else
// from the term students are registering for.

/** Keys for queries that don't run yet (no source: nothing is read). */
const NO_HASH = "0000000000000000";
const NO_TERM = "000000";

export interface PlanCourseFacts {
  /** The term the catalog's facts are from; null until the term list loads. */
  term: Term | null;
  /** The course in that term's catalog: null when it isn't offered then. */
  termCourse: Course | null | undefined;
  seats: SeatsMap | null;
  /** When Testudo counted the seats. */
  seatsAsOf: string | null;
  offering: ReturnType<typeof useCourseOffering>;
  planetTerp: ReturnType<typeof useInstructors>;
  /**
   * Every fact is in, or has failed: the term, the course in its catalog,
   * when it runs, its seats and PlanetTerp's grades. Course details waits
   * for it, so its facts and sections are drawn once, where they stay.
   */
  settled: boolean;
}

export function usePlanCourseFacts(
  course: CourseIndexEntry,
  target: FourYearTerm,
): PlanCourseFacts {
  const source = usePublishedSource((s) => s.source);
  const terms = useQuery(termsQuery(source)).data?.terms ?? null;
  const term = useMemo(() => {
    if (!terms) return null;
    const planned = terms.find((t) => t.id === target && t.status === "active");
    return planned ?? pickTerm(terms, null) ?? null;
  }, [terms, target]);
  const termId = term?.id ?? null;
  const dept = course.code.slice(0, 4);

  const manifest = useQuery(
    manifestQuery(termId ? source : null, termId ?? NO_TERM),
  );
  const entry = manifest.data?.departments.find((d) => d.code === dept);
  const chunk = useQuery(
    deptChunkQuery(
      termId && entry ? source : null,
      termId ?? NO_TERM,
      entry ?? { code: dept, hash: NO_HASH },
    ),
  );
  const seatsEntry = manifest.data?.seats ?? null;
  const seats = useQuery(
    seatsQuery(
      termId && seatsEntry ? source : null,
      termId ?? NO_TERM,
      seatsEntry?.hash ?? NO_HASH,
    ),
  );
  // Settled once the manifest says the department isn't there, or its
  // chunk is in; a failed read leaves the facts to the course index.
  const termCourse: Course | null | undefined =
    termId === null
      ? undefined
      : manifest.data === undefined
        ? manifest.isError
          ? null
          : undefined
        : !entry
          ? null
          : chunk.data
            ? (chunk.data.courses.find((c) => c.code === course.code) ?? null)
            : chunk.isError
              ? null
              : undefined;

  const offering = useCourseOffering(
    [course.code, ...course.crossListings],
    termId ?? NO_TERM,
    Boolean(termCourse),
    terms,
    {
      // From the semester itself on: "Next likely Spring 2030" over "Add to
      // Spring 2029" read as if it didn't run then.
      after:
        target === "before"
          ? undefined
          : isSemester(target)
            ? previousSemester(target)
            : target,
      also: course.offered,
    },
  );
  const planetTerp = useInstructors(dept);
  const settled =
    term !== null &&
    termCourse !== undefined &&
    offering !== null &&
    (seatsEntry === null || seats.data !== undefined || seats.isError) &&
    planetTerp.state !== "loading";
  return {
    settled,
    term,
    termCourse,
    seats: seats.data?.seats ?? null,
    // The scheduler's order (~/state/data-hooks, useSeatsFreshness): the
    // department's own time when its counts were kept from an older crawl,
    // then the counts', then the manifest's, so both products say one time
    // for the same counts.
    seatsAsOf:
      entry?.seatsAsOf ??
      seats.data?.asOf ??
      seatsEntry?.asOf ??
      seatsEntry?.fetchedAt ??
      null,
    offering,
    planetTerp,
  };
}
