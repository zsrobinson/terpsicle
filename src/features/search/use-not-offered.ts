import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import {
  type NotOfferedMatch,
  notOfferedMatches,
  type OfferedCourse,
  readHistoryOffered,
} from "~/core/history/offered";
import type { CourseCode, TermId } from "~/core/schema";
import type { HistoryOffered } from "~/core/schema/history";
import { isFiltering, type SearchFilters } from "~/core/search/filters";
import { parseCourseQuery } from "~/core/search/tokens";
import { useCatalog } from "~/state/catalog-store";
import { useTermCatalog } from "~/state/hooks";
import { offeredManifestQuery, offeredQuery } from "~/state/query/history";
import { usePublishedSource } from "~/state/query/published";
import { type SearchEngine, useSearchIndex } from "~/state/search-engine";
import { searchInfoFor } from "./use-course-search";

// Courses a search matches that the term doesn't have (the owner,
// 2026-10-05: "if i search for class X on the schedule tab, nothing shows
// up. we do know this course exists, though"). They come from the offered
// file (DATA.md §3.5), read once someone's in the box, and show after the
// term's own results, greyed, with when they run. A search with filters on
// shows none: the file doesn't know sections, GenEds or levels.

export type NotOffered = {
  readonly courses: readonly NotOfferedMatch[];
  /** Some could still come: the file they're in is on its way. */
  readonly pending: boolean;
};

const NONE: NotOffered = { courses: [], pending: false };
const PENDING: NotOffered = { courses: [], pending: true };

const courses = new WeakMap<
  HistoryOffered,
  ReadonlyMap<CourseCode, OfferedCourse>
>();

/** The offered file's courses by code, read once per file. */
function offeredCourses(
  file: HistoryOffered,
): ReadonlyMap<CourseCode, OfferedCourse> {
  let found = courses.get(file);
  if (!found) {
    found = readHistoryOffered(file);
    courses.set(file, found);
  }
  return found;
}

/** The offered file's courses, as the index reads them: code and title. */
const offeredDocs = (engine: SearchEngine, file: HistoryOffered) =>
  file.courses.map(([code, title, min, max]) =>
    engine.searchRowDoc([code, title ?? code, min ?? 0, max ?? 0, []]),
  );

/**
 * The search's matches the term doesn't have, best first. `soon`: the box
 * has focus, so the file is fetched ahead of the first letter.
 */
export function useNotOffered(
  termId: TermId | null,
  query: string,
  filters: SearchFilters,
  soon: boolean,
): NotOffered {
  const catalog = useTermCatalog(termId);
  const terms = useCatalog((s) => s.terms);
  const source = usePublishedSource((s) => s.source);
  const index = catalog?.settled ? catalog.index : undefined;
  const parsed = useMemo(
    () => (index ? parseCourseQuery(query, searchInfoFor(index)) : null),
    [index, query],
  );
  // Words only: a code pattern or a filter is about this term's sections.
  const text =
    parsed &&
    parsed.patterns.length === 0 &&
    parsed.tokens.length === 0 &&
    !isFiltering(filters)
      ? parsed.text.trim()
      : "";
  const enabled = text !== "" || soon;
  const manifest = useQuery({ ...offeredManifestQuery(source), enabled });
  const file = useQuery({
    ...offeredQuery(source, manifest.data?.hash),
    enabled,
  });
  const ready = useSearchIndex(file.data, offeredDocs);
  // A read that failed once isn't waited for: it's tried again unseen.
  const reading = manifest.data ? file : manifest;
  const pending =
    index !== undefined &&
    (file.data
      ? !ready
      : reading.fetchStatus === "fetching" && reading.failureCount === 0);
  return useMemo(() => {
    if (!text) return NONE;
    if (pending) return PENDING;
    if (!index || !ready || !file.data || !terms || !termId) return NONE;
    const { engine, search } = ready;
    const now = terms.reduce((a, t) => (t.id > a ? t.id : a), termId);
    const courses = notOfferedMatches({
      ranked: engine.searchCourses(search, text),
      inTerm: (code) => index.courses.has(code),
      offered: offeredCourses(file.data),
      recorded: file.data.terms,
      listed: new Set(
        terms.filter((t) => t.status === "active").map((t) => t.id),
      ),
      now,
      termId,
      query: text,
    });
    return { courses, pending: false };
  }, [text, pending, index, ready, file.data, terms, termId]);
}
