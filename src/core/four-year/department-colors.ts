import { defaultCourseColor } from "../color/color";
import {
  type CourseCode,
  type CourseColor,
  DEPARTMENT_COLORS_MAX,
  type DeptCode,
  type SyncedPrefs,
  type WildcardPattern,
} from "../schema";
import type { FourYearDoc, FourYearEntry } from "../schema/four-year";

// Plan colors blocks by department, as people color a four-year spreadsheet:
// every CMSC course one tint, every SOCY another. The tints are the course
// palette (`COURSE_COLORS`, contrast-checked in both themes). A department
// you pick a color for keeps it everywhere (synced prefs' `plan` key); the
// rest get a default worked out from the plan, never stored.

/** "CMSC132", "MATH241H" or a pattern like "CMSC4XX" → "CMSC". */
export function departmentOf(code: CourseCode | WildcardPattern): DeptCode {
  return code.slice(0, 4);
}

/**
 * The department a block wears: a course's own; a pattern placeholder's
 * ("Any CMSC course" is CMSCXXX); transfer credit's "Counts as" course, or
 * else the placeholder Testudo gave it ("CHEM1XX"). A GenEd placeholder
 * and credit that's no course have none.
 */
export function entryDepartment(entry: FourYearEntry): DeptCode | null {
  switch (entry.kind) {
    case "course":
      return departmentOf(entry.code);
    case "wildcard":
      return entry.wildcard.kind === "pattern"
        ? departmentOf(entry.wildcard.pattern)
        : null;
    case "credit": {
      const code = entry.countsAs ?? entry.equivalentPattern ?? null;
      return code === null ? null : departmentOf(code);
    }
  }
}

/**
 * A color for every department in the plan. Your picks win. Every other
 * department gets the palette color least used by those already colored,
 * and among those the hue farthest from theirs (`distinctColor`), so a
 * legend of four reads as four colors, not violet beside indigo. Ties go
 * by a hash of its name (`defaultCourseColor`), so CMSC tends to be the
 * same color in every plan.
 *
 * Departments are colored most blocks first, then alphabetically: the
 * departments a plan is mostly made of claim their colors first, and adding
 * a course of a new department that comes last can't move a color already
 * there. (One that ties a single-course department and sorts before it
 * can; a pick pins a color for good.) Blocks, not credits, because a course's credits arrive
 * with its department's index file, and colors shouldn't move as files load.
 */
export function departmentColors(
  doc: Pick<FourYearDoc, "entries">,
  overrides: Readonly<Partial<Record<DeptCode, CourseColor>>>,
): Map<DeptCode, CourseColor> {
  const blocks = new Map<DeptCode, number>();
  for (const entry of doc.entries) {
    const dept = entryDepartment(entry);
    if (dept !== null) blocks.set(dept, (blocks.get(dept) ?? 0) + 1);
  }
  const order = [...blocks].sort(
    ([a, m], [b, n]) => n - m || (a < b ? -1 : a > b ? 1 : 0),
  );
  const out = new Map<DeptCode, CourseColor>();
  const used: CourseColor[] = [];
  for (const [dept] of order) {
    const picked = overrides[dept];
    if (picked === undefined) continue;
    out.set(dept, picked);
    used.push(picked);
  }
  for (const [dept] of order) {
    if (out.has(dept)) continue;
    const color = defaultCourseColor(dept, used);
    out.set(dept, color);
    used.push(color);
  }
  // Insertion order is the coloring order; callers read by department.
  return out;
}

/** The department colors you've picked in Plan. */
export function departmentColorOverrides(
  prefs: SyncedPrefs,
): Readonly<Record<DeptCode, CourseColor>> {
  return prefs.plan?.departmentColors ?? {};
}

/**
 * The prefs with a department's color picked, or back to its default with
 * null; the same object when nothing changes. The newest pick is last, and
 * past `DEPARTMENT_COLORS_MAX` the oldest go.
 */
export function withDepartmentColor(
  prefs: SyncedPrefs,
  dept: DeptCode,
  color: CourseColor | null,
): SyncedPrefs {
  const had = departmentColorOverrides(prefs);
  if ((had[dept] ?? null) === color) return prefs;
  const { [dept]: _old, ...rest } = had;
  const entries = Object.entries(rest);
  if (color !== null) entries.push([dept, color]);
  return {
    ...prefs,
    plan: {
      ...prefs.plan,
      departmentColors: Object.fromEntries(
        entries.slice(-DEPARTMENT_COLORS_MAX),
      ),
    },
  };
}
