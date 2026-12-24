import type { QueryClient } from "@tanstack/react-query";
import { wildcardLabel } from "~/core/catalog/wildcard";
import { displayTitle } from "~/core/four-year/display-title";
import { addedLine } from "~/core/four-year/handoff";
import { type FourYearAction, fourYearReducer } from "~/core/four-year/reducer";
import { templateRef, templateSemesters } from "~/core/four-year/templates";
import { fourYearTermLabel } from "~/core/four-year/terms";
import { importSummary } from "~/core/four-year/transcript";
import { choicesForWildcard } from "~/core/four-year/wildcards";
import type {
  CourseCode,
  CourseIndexEntry,
  GenEdCode,
  Grade,
  LocalId,
  TermId,
  Wildcard,
} from "~/core/schema";
import {
  FOUR_YEAR_MAX_ENTRIES,
  type FourYearCourseDetails,
  type FourYearCreditEntry,
  type FourYearDoc,
  type FourYearEntry,
  type FourYearProblem,
  type FourYearTemplate,
  type FourYearTerm,
  WILDCARD_CREDITS,
} from "~/core/schema/four-year";
import { track } from "~/lib/analytics";
import { newLocalId, nowIso } from "~/state/ids";
import { loadIndexEntry } from "./data";
import { activeDoc, useFourYear } from "./store";
import { showPlanNote } from "./toasts";

// Plan's actions as people name them: each one dispatches to the core
// reducer with an id and the time, says what happened for the undo toast,
// and counts itself for analytics (never with a course code, V3 §6).

const dispatch = (
  ...args: Parameters<ReturnType<typeof useFourYear.getState>["dispatch"]>
) => useFourYear.getState().dispatch(...args);

/** What a block is called in a toast: its code, or the placeholder's pattern. */
export function entryName(entry: FourYearEntry): string {
  if (entry.kind === "course") return entry.code;
  if (entry.kind === "wildcard")
    return entry.wildcard.kind === "pattern"
      ? entry.wildcard.pattern
      : wildcardLabel(entry.wildcard);
  return displayTitle(entry.title);
}

/** The empty state's "Import your transcript": a plan to import into. */
export function createDocForImport(firstTermId: TermId): void {
  if (
    dispatch({ type: "create", id: newLocalId(), firstTermId, now: nowIso() })
  )
    track("four_year_created", { source: "import" });
}

/** The empty state's "Start your plan": empty semesters to fill. */
export function createEmptyDoc(firstTermId: TermId): void {
  if (
    dispatch({ type: "create", id: newLocalId(), firstTermId, now: nowIso() })
  )
    track("four_year_created", { source: "empty" });
}

/**
 * `/plan?demo=1`: the Computer Science plan, as the scheduler's demo is its
 * demo schedule. Loaded on demand: no page carries it otherwise.
 */
export async function openDemoPlan(firstTermId: TermId): Promise<void> {
  const { loadTemplates } = await import("./template-files");
  const [template] = await loadTemplates();
  if (template) newDocFromTemplate(template, firstTermId);
}

export function duplicateDoc(doc: FourYearDoc): void {
  if (
    dispatch(
      { type: "duplicate", docId: doc.id, id: newLocalId(), now: nowIso() },
      `Made a copy of ${doc.name}`,
    )
  )
    track("four_year_created", { source: "copy" });
}

export function newDoc(firstTermId: TermId): void {
  if (
    dispatch(
      { type: "create", id: newLocalId(), firstTermId, now: nowIso() },
      "Started a new four-year plan",
    )
  )
    track("four_year_created", { source: "empty" });
}

export function deleteDoc(doc: FourYearDoc): void {
  dispatch({ type: "delete", docId: doc.id }, `Deleted ${doc.name}`);
}

export function renameDoc(doc: FourYearDoc, name: string): void {
  dispatch(
    { type: "rename", docId: doc.id, name, now: nowIso() },
    `Renamed to ${name.trim()}`,
  );
}

export function setFirstTerm(doc: FourYearDoc, firstTermId: TermId): void {
  dispatch(
    { type: "set-first-term", docId: doc.id, firstTermId, now: nowIso() },
    `Starts in ${fourYearTermLabel(firstTermId)} now`,
  );
}

/** A full plan takes no more: Add says why, as Import does. */
function planFull(): null {
  showPlanNote(
    `A four-year plan holds up to ${FOUR_YEAR_MAX_ENTRIES} courses. Remove one to add another.`,
  );
  return null;
}

/** A course as someone adds it: its credits are Testudo's. */
function courseEntry(code: CourseCode, term: FourYearTerm): FourYearEntry {
  return {
    kind: "course",
    id: newLocalId(),
    term,
    code,
    credits: null,
    genEdChoices: {},
    source: "typed",
    transcript: null,
  };
}

/** How many courses a semester's line and its toast name before counting. */
export const SHOWN_COURSES = 3;

/** Adds a course to a semester; the new entry's id, or null when it's full. */
export function addCourse(
  doc: FourYearDoc,
  code: string,
  term: FourYearTerm,
  via: "search" | "column",
): LocalId | null {
  const entry = courseEntry(code, term);
  if (
    !dispatch(
      { type: "add", docId: doc.id, entry, now: nowIso() },
      `Added ${code} to ${fourYearTermLabel(term)}`,
    )
  )
    return planFull();
  track("four_year_course_added", { via });
  return entry.id;
}

/** "Add them" on a semester's card: its schedule's courses, in one step for Undo. */
export function addFromSchedule(
  doc: FourYearDoc,
  term: TermId,
  codes: readonly CourseCode[],
  schedule: string,
): void {
  // All of them or none: the toast names every one.
  if (doc.entries.length + codes.length > FOUR_YEAR_MAX_ENTRIES) {
    planFull();
    return;
  }
  const added = dispatch(
    {
      type: "add-entries",
      docId: doc.id,
      entries: codes.map((code) => courseEntry(code, term)),
      now: nowIso(),
    },
    addedLine(codes, schedule, SHOWN_COURSES),
  );
  if (added) track("four_year_course_added", { via: "schedule" });
}

/** Adds a placeholder to a semester; the new entry's id, or null when it's full. */
export function addPlaceholder(
  doc: FourYearDoc,
  wildcard: Wildcard,
  term: FourYearTerm,
): LocalId | null {
  const entry: FourYearEntry = {
    kind: "wildcard",
    id: newLocalId(),
    term,
    wildcard,
    credits: WILDCARD_CREDITS.default,
    source: "typed",
  };
  if (
    !dispatch(
      { type: "add", docId: doc.id, entry, now: nowIso() },
      `Added ${entryName(entry)} to ${fourYearTermLabel(term)}`,
    )
  )
    return planFull();
  track("four_year_wildcard_added", { kind: wildcard.kind });
  return entry.id;
}

/**
 * "Pick" in Search: loads the course's department first, so a GenEd
 * placeholder's choice comes from the catalog's groups, not the search row.
 */
export async function pickForPlaceholder(
  entryId: LocalId,
  code: CourseCode,
  client: QueryClient,
): Promise<void> {
  const course = await loadIndexEntry(client, code);
  const doc = activeDoc(useFourYear.getState());
  if (!doc) return;
  resolvePlaceholder(doc, entryId, course ?? { code, genEds: [] });
}

export function resolvePlaceholder(
  doc: FourYearDoc,
  entryId: LocalId,
  course: Pick<CourseIndexEntry, "code" | "genEds">,
): void {
  const entry = doc.entries.find((e) => e.id === entryId);
  if (entry?.kind !== "wildcard") return;
  if (
    dispatch(
      {
        type: "resolve-wildcard",
        docId: doc.id,
        entryId,
        code: course.code,
        credits: null,
        genEdChoices: choicesForWildcard(entry.wildcard, course),
        now: nowIso(),
      },
      `Picked ${course.code} for ${entryName(entry)}`,
    )
  ) {
    track("four_year_wildcard_resolved", { kind: entry.wildcard.kind });
    track("four_year_course_added", { via: "wildcard-resolve" });
  }
}

export function moveEntry(
  doc: FourYearDoc,
  entry: FourYearEntry,
  term: FourYearTerm,
  via: "drag" | "menu",
  index?: number,
): void {
  const moved = dispatch(
    {
      type: "move",
      docId: doc.id,
      entryId: entry.id,
      term,
      ...(index === undefined ? {} : { index }),
      now: nowIso(),
    },
    entry.term === term
      ? `Moved ${entryName(entry)} within ${fourYearTermLabel(term)}`
      : `Moved ${entryName(entry)} to ${fourYearTermLabel(term)}`,
  );
  if (moved) track("four_year_course_moved", { via });
}

export function removeEntry(doc: FourYearDoc, entry: FourYearEntry): void {
  dispatch(
    { type: "remove", docId: doc.id, entryId: entry.id, now: nowIso() },
    `Removed ${entryName(entry)} from ${fourYearTermLabel(entry.term)}`,
  );
}

/**
 * Problems' one tap for several fixes of a kind ("Remove the 3 planned
 * repeats"): their removals in one step, which Undo takes back whole.
 */
export function removeEntries(
  doc: FourYearDoc,
  kind: FourYearProblem["kind"],
  entryIds: readonly LocalId[],
  label: string,
): void {
  if (entryIds.length === 0) return;
  if (
    dispatch(
      { type: "remove-entries", docId: doc.id, entryIds, now: nowIso() },
      label,
    )
  )
    track("four_year_problems_fixed_together", {
      kind,
      count: entryIds.length,
    });
}

export function setCredits(
  doc: FourYearDoc,
  entry: FourYearEntry,
  credits: number | null,
): void {
  dispatch(
    {
      type: "set-credits",
      docId: doc.id,
      entryId: entry.id,
      credits,
      now: nowIso(),
    },
    credits === null
      ? `${entryName(entry)} counts Testudo's credits`
      : `${entryName(entry)} counts ${credits} ${credits === 1 ? "credit" : "credits"}`,
  );
}

export function setGenEdChoice(
  doc: FourYearDoc,
  entry: FourYearEntry,
  group: number,
  code: GenEdCode | null,
): void {
  dispatch(
    {
      type: "set-choice",
      docId: doc.id,
      entryId: entry.id,
      group,
      code,
      now: nowIso(),
    },
    code === null
      ? `${entryName(entry)} counts where it helps most`
      : `${entryName(entry)} counts as ${code}`,
  );
}

export function applyFix(doc: FourYearDoc, problem: FourYearProblem): void {
  const fix = problem.fix;
  if (!fix) return;
  // The same step the reducer takes, so undo takes it back in one go.
  const now = nowIso();
  const action: FourYearAction =
    fix.kind === "move"
      ? {
          type: "move",
          docId: doc.id,
          entryId: fix.entryId,
          term: fix.term,
          now,
        }
      : fix.kind === "remove"
        ? { type: "remove", docId: doc.id, entryId: fix.entryId, now }
        : {
            type: "set-details",
            docId: doc.id,
            code: fix.code,
            details: fix.details,
            credits: fix.credits,
            now,
          };
  if (dispatch(action, fix.label))
    track("four_year_problem_fix_applied", { kind: problem.kind });
}

/**
 * What someone says a course Testudo doesn't list was: every entry of its
 * code takes the details and credits. Null details clear them.
 */
export function setDetails(
  doc: FourYearDoc,
  code: CourseCode,
  details: FourYearCourseDetails | null,
  credits: number | null,
): void {
  const saved = dispatch(
    {
      type: "set-details",
      docId: doc.id,
      code,
      details,
      credits,
      now: nowIso(),
    },
    details === null
      ? `Cleared ${code}'s course info`
      : details.countsAs
        ? `${code} counts as ${details.countsAs}`
        : `Saved ${code}'s course info`,
  );
  if (saved)
    track("four_year_details_saved", {
      genEds: details?.genEds.length ?? 0,
      countsAs: !!details?.countsAs,
      of: "course",
    });
}

/**
 * What AP, exam or transfer credit with no UMD course counts as, and its
 * credits and GenEds. Null `countsAs` says it's no UMD course.
 */
export function setCreditInfo(
  doc: FourYearDoc,
  entry: FourYearCreditEntry,
  info: {
    countsAs: CourseCode | null;
    credits: number;
    genEds: readonly GenEdCode[];
  },
): void {
  const saved = dispatch(
    {
      type: "set-credit",
      docId: doc.id,
      entryId: entry.id,
      ...info,
      now: nowIso(),
    },
    info.countsAs
      ? `${displayTitle(entry.title)} counts as ${info.countsAs}`
      : `Saved ${displayTitle(entry.title)}`,
  );
  if (saved)
    track("four_year_details_saved", {
      genEds: info.genEds.length,
      countsAs: info.countsAs !== null,
      of: "credit",
    });
}

/**
 * Import's one step (V3 §2.10): the transcript replaces the done and
 * in-progress semesters, in one action that Undo takes back whole.
 */
export function importTranscript(
  doc: FourYearDoc,
  imported: {
    replace: readonly FourYearTerm[];
    entries: readonly FourYearEntry[];
    grades: Readonly<Record<LocalId, Grade>>;
    notTaken: readonly { term: FourYearTerm; code: CourseCode }[];
  },
  /** A second sentence for the toast, from the plan as the import leaves it. */
  note?: (after: FourYearDoc) => string | null,
): boolean {
  const action: FourYearAction = {
    type: "import",
    docId: doc.id,
    replace: imported.replace,
    entries: imported.entries,
    grades: imported.grades,
    notTaken: imported.notTaken,
    now: nowIso(),
  };
  const after = note
    ? fourYearReducer({ docs: [doc] }, action).docs[0]
    : undefined;
  const more = after ? note?.(after) : null;
  const summary = importSummary(imported.entries);
  const changed = dispatch(action, more ? `${summary}. ${more}` : summary);
  if (changed)
    track("transcript_imported", {
      lines: imported.entries.length,
    });
  return changed;
}

/**
 * One course's grade, typed or changed from its panel or its right-click menu,
 * with Undo. The toast names the course, never the grade.
 */
export function setGrade(
  doc: FourYearDoc,
  entry: FourYearEntry,
  grade: Grade | null,
): void {
  dispatch(
    {
      type: "set-grade",
      docId: doc.id,
      entryId: entry.id,
      grade,
      now: nowIso(),
    },
    grade === null
      ? `Cleared ${entryName(entry)}'s grade`
      : `Changed ${entryName(entry)}'s grade`,
  );
}

/**
 * The plan menu's "Remove grades" (V3 §2.5): every grade in the plan, with
 * Undo; or a semester menu's "Clear grades", that semester's.
 */
export function removeGrades(doc: FourYearDoc, term?: FourYearTerm): void {
  dispatch(
    { type: "remove-grades", docId: doc.id, term, now: nowIso() },
    term === undefined
      ? `Removed the grades from ${doc.name}`
      : `Cleared ${fourYearTermLabel(term)}'s grades`,
  );
}

/** A new four-year plan with a template's courses, in one step Undo takes back (`?demo=1`). */
export function newDocFromTemplate(
  template: FourYearTemplate,
  firstTermId: TermId,
): void {
  if (
    dispatch(
      {
        type: "create",
        id: newLocalId(),
        firstTermId,
        now: nowIso(),
        template: {
          ref: templateRef(template),
          semesters: templateSemesters(template, newLocalId),
        },
      },
      `Started a new four-year plan from the ${template.name} sample plan`,
    )
  ) {
    track("four_year_created", { source: "template" });
    track("template_applied", { template: template.id });
  }
}
