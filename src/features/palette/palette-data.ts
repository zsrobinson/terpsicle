import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { pickTerm } from "~/core/catalog/terms";
import {
  type CourseSeats,
  courseSeats,
  matchNames,
  matchPages,
  namedCourse,
  PALETTE_LIMITS,
  PALETTE_PAGES,
  type PalettePage,
  type SectionSeats,
  seatsByCourse,
} from "~/core/palette/palette";
import type {
  CourseCode,
  CourseSearchRow,
  IsoDate,
  PlanetTerpIndex,
  Term,
} from "~/core/schema";
import type { TodoItem } from "~/core/schema/todo-api";
import type { CourseSearch } from "~/core/search/search";
import { editablePlan } from "~/features/courses/actions";
import { cachedWeeks } from "~/features/todo/todo-queries";
import { pageSource } from "~/lib/published-source";
import {
  manifestQuery,
  planetTerpIndexQuery,
  planetTerpManifestQuery,
  seatsQuery,
  termsQuery,
} from "~/state/query/catalog";
import {
  courseIndexManifestQuery,
  courseSearchQuery,
} from "~/state/query/course-index";
import { usePublishedSource } from "~/state/query/published";
import { type SearchEngine, useSearchEngine } from "~/state/search-engine";
import { useUi } from "~/state/ui-store";
import { useWorkspace } from "~/state/workspace-store";

// What one search reads (./palette.tsx), all through the published queries
// every product shares (~/state/query), so it never boots a product of its
// own: the term list (for the term on screen), that term's seats, the course
// index's rows (every course, any term) for the course engine, PlanetTerp's
// index for people, the to-dos this device already has, and the plan the
// page has loaded, if any, for "Add to plan". Each part fails quietly to
// "not yet": the rest still shows.

export type PaletteItem =
  | {
      kind: "add";
      id: string;
      code: CourseCode;
      planName: string;
    }
  | { kind: "schedule"; id: string; code: CourseCode }
  | {
      kind: "course";
      id: string;
      row: CourseSearchRow;
      seats: CourseSeats | null;
    }
  | { kind: "section"; id: string; code: CourseCode; seats: SectionSeats }
  | {
      kind: "instructor";
      id: string;
      name: string;
      depts: readonly string[];
    }
  | { kind: "chat"; id: string; code: CourseCode; title: string }
  | { kind: "todo"; id: string; item: TodoItem }
  | { kind: "page"; id: string; to: PalettePage; label: string };

export interface PaletteResults {
  readonly term: Term | undefined;
  /** Groups in order, each non-empty. */
  readonly groups: readonly {
    readonly id: keyof typeof PALETTE_LIMITS;
    readonly items: readonly PaletteItem[];
  }[];
  /** The course index is still on its way: courses may be missing. */
  readonly loading: boolean;
}

const searches = new WeakMap<readonly CourseSearchRow[], CourseSearch>();
const rowMaps = new WeakMap<
  readonly CourseSearchRow[],
  ReadonlyMap<CourseCode, CourseSearchRow>
>();

function rowSearch(engine: SearchEngine, rows: readonly CourseSearchRow[]) {
  let search = searches.get(rows);
  if (!search) {
    search = engine.createRowSearch(rows);
    searches.set(rows, search);
  }
  let byCode = rowMaps.get(rows);
  if (!byCode) {
    byCode = new Map(rows.map((r) => [r[0], r]));
    rowMaps.set(rows, byCode);
  }
  return { search, byCode };
}

type Person = { slug: string; name: string; depts: readonly string[] };
const people = new WeakMap<PlanetTerpIndex, readonly Person[]>();

function peopleOf(index: PlanetTerpIndex): readonly Person[] {
  let list = people.get(index);
  if (!list) {
    list = Object.entries(index.instructors).map(([slug, entry]) => ({
      slug,
      name: entry[0],
      depts: entry[1],
    }));
    people.set(index, list);
  }
  return list;
}

/** Everything one search can show for `query`. */
export function usePaletteResults(query: string): PaletteResults {
  const source = usePublishedSource((s) => s.source);
  const client = useQueryClient();
  const engine = useSearchEngine();
  const lastTermId = useUi((s) => s.lastTermId);
  // The plan the page has loaded (Schedule, a course's page): none
  // elsewhere, so no "Add to plan" there.
  const restored = useUi((s) => s.restored);
  const plans = useWorkspace((s) => s.plans);

  useEffect(() => {
    pageSource().catch(() => {});
  }, []);

  const terms = useQuery(termsQuery(source));
  const term = terms.data ? pickTerm(terms.data.terms, lastTermId) : undefined;
  const manifest = useQuery({
    ...manifestQuery(source, term?.id ?? "000000"),
    enabled: Boolean(term),
  });
  const seatsHash = manifest.data?.seats?.hash;
  const seats = useQuery({
    ...seatsQuery(source, term?.id ?? "000000", seatsHash ?? "none"),
    enabled: Boolean(term && seatsHash),
  });
  const indexManifest = useQuery(courseIndexManifestQuery(source));
  const rows = useQuery(
    courseSearchQuery(source, indexManifest.data?.search.hash),
  );
  const typed = query.trim() !== "";
  const ptManifest = useQuery({
    ...planetTerpManifestQuery(source),
    enabled: typed,
  });
  const ptIndex = useQuery({
    ...planetTerpIndexQuery(source, ptManifest.data?.index?.hash),
    enabled: typed,
  });

  const byCourse = useMemo(
    () => (seats.data ? seatsByCourse(seats.data.seats) : null),
    [seats.data],
  );

  return useMemo((): PaletteResults => {
    const out: PaletteResults["groups"][number][] = [];
    const push = (
      id: PaletteResults["groups"][number]["id"],
      items: PaletteItem[],
    ) => {
      const kept = items.slice(0, PALETTE_LIMITS[id]);
      if (kept.length > 0) out.push({ id, items: kept });
    };
    const loading = !rows.data || !engine;
    if (!typed) {
      // Nothing typed: every page, to go somewhere by keyboard.
      out.push({
        id: "pages",
        items: PALETTE_PAGES.map((p) => ({
          kind: "page",
          id: `page-${p.to}`,
          to: p.to,
          label: p.label,
        })),
      });
      return { term, groups: out, loading };
    }

    const named = namedCourse(query);
    const found =
      engine && rows.data ? rowSearch(engine, rows.data.courses) : null;
    const codes = found
      ? (engine?.searchCourses(found.search, query) ?? [])
      : [];
    const courseRows = codes
      .slice(0, PALETTE_LIMITS.courses)
      .flatMap((code) => {
        const row = found?.byCode.get(code);
        return row ? [row] : [];
      });

    // Actions: on the top course, when it's the one the query names.
    const top = courseRows[0];
    const exact = top && named === top[0] ? top : undefined;
    const plan = restored && plans.length > 0 ? editablePlan() : null;
    const actions: PaletteItem[] = [];
    if (exact && byCourse?.has(exact[0])) {
      if (plan && !plan.courses.some((c) => c.courseCode === exact[0]))
        actions.push({
          kind: "add",
          id: `add-${exact[0]}`,
          code: exact[0],
          planName: plan.name,
        });
      actions.push({
        kind: "schedule",
        id: `schedule-${exact[0]}`,
        code: exact[0],
      });
    }
    push("actions", actions);

    push(
      "courses",
      courseRows.map((row) => ({
        kind: "course",
        id: `course-${row[0]}`,
        row,
        seats: byCourse ? courseSeats(byCourse, row[0]) : null,
      })),
    );

    const sectionsOf = exact ? (byCourse?.get(exact[0]) ?? []) : [];
    push(
      "sections",
      sectionsOf.map((s) => ({
        kind: "section",
        id: `section-${exact?.[0]}-${s.section}`,
        code: exact?.[0] ?? "",
        seats: s,
      })),
    );

    push(
      "instructors",
      ptIndex.data
        ? matchNames(
            query,
            peopleOf(ptIndex.data),
            (p) => p.name,
            PALETTE_LIMITS.instructors,
          ).map((p) => ({
            kind: "instructor",
            id: `instructor-${p.slug}`,
            name: p.name,
            depts: p.depts,
          }))
        : [],
    );

    // A course's room is for the courses the term has.
    push(
      "chat",
      courseRows
        .filter((row) => byCourse?.has(row[0]))
        .slice(0, PALETTE_LIMITS.chat)
        .map((row) => ({
          kind: "chat",
          id: `chat-${row[0]}`,
          code: row[0],
          title: row[1],
        })),
    );

    const items = new Map<string, TodoItem>();
    for (const week of cachedWeeks(client))
      for (const item of week.list.items)
        if (!week.list.done.includes(item.uid)) items.set(item.uid, item);
    push(
      "todos",
      matchNames(
        query,
        items.values(),
        (t) => `${t.title} ${t.courseCode ?? t.courseLabel ?? ""}`,
        PALETTE_LIMITS.todos,
      ).map((item) => ({ kind: "todo", id: `todo-${item.uid}`, item })),
    );

    push(
      "pages",
      matchPages(query, PALETTE_LIMITS.pages).map((p) => ({
        kind: "page",
        id: `page-${p.to}`,
        to: p.to,
        label: p.label,
      })),
    );
    return { term, groups: out, loading };
  }, [
    query,
    typed,
    term,
    engine,
    rows.data,
    byCourse,
    ptIndex.data,
    restored,
    plans,
    client,
  ]);
}

/** A to-do's day, for its link. */
export function todoDay(item: TodoItem): IsoDate | undefined {
  return item.dueDate ?? undefined;
}
