import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { courseDept } from "~/core/catalog/plan-diff";
import type { CourseCode } from "~/core/schema";
import { fourYearCoursesQuery } from "./queries";

/**
 * The titles of classes you took, for their rows (~/components/class-row) on
 * Home and Reviews. They come from the course index, which has every term's
 * courses, not only this one's. One that hasn't loaded, or that the index
 * doesn't have, is null, and its row says the rest.
 */
export function useClassTitles(
  rows: readonly { course: CourseCode }[] | null,
): (course: CourseCode) => string | null {
  const depts = useMemo(
    () => [...new Set((rows ?? []).map((r) => courseDept(r.course)))].sort(),
    [rows],
  );
  const { data } = useQuery({
    ...fourYearCoursesQuery(depts),
    enabled: depts.length > 0,
    // A class you've just reviewed leaves the list: the others keep theirs.
    placeholderData: keepPreviousData,
  });
  return (course) => data?.courses.get(course)?.title ?? null;
}
