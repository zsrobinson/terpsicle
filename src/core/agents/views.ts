// What the MCP account tools' reads answer (docs/MCP.md,
// "Signing in"): a person's synced docs, shaped for an agent. Plain
// words where a person would read them ("Fall 2027", "MWF 10am–10:50am"),
// ids where the agent needs one for the next call.
//
// Grades never get here: the four-year view takes a doc with its `grades`
// map already gone (src/server/sync/store.ts drops it as it opens the body),
// and its type says so, so no view can reach for one (docs/V3.md §2.5).
import { termLabel } from "~/core/catalog/terms";
import { byTab, isMainPlan, mainPlanFor } from "~/core/plans/main-plan";
import type { MainPlans, Plan, SettingsDoc } from "~/core/schema";
import type { FourYearDoc, FourYearTerm } from "~/core/schema/four-year";
import { formatDays, formatTimeRange } from "~/core/time/format";

/** A four-year doc as the server may hold it in memory for an agent. */
export type FourYearWithoutGrades = Omit<FourYearDoc, "grades">;

function term(id: string) {
  return { id, name: termLabel(id) };
}

/**
 * One plan. `plans` and `mainPlans` decide whether it's main, as the app
 * does: a term with no choice, or whose choice is gone, has its first tab.
 */
export function planView(
  plan: Plan,
  plans: readonly Plan[],
  mainPlans: Readonly<MainPlans>,
) {
  const registered = new Set(plan.registered ?? []);
  return {
    id: plan.id,
    name: plan.name,
    term: term(plan.termId),
    main: isMainPlan(plan, plans, mainPlans),
    updatedAt: plan.updatedAt,
    courses: plan.courses.map((c) => {
      const section = c.sectionCode ? `${c.courseCode}-${c.sectionCode}` : null;
      return {
        course: c.courseCode,
        // Null: saved for later, not placed on the week.
        section,
        registered: section !== null && registered.has(section),
      };
    }),
  };
}

/** Every plan, newest term first, then in tab order. */
export function plansView(
  plans: readonly Plan[],
  mainPlans: Readonly<MainPlans>,
) {
  return [...plans]
    .sort((a, b) =>
      a.termId === b.termId ? byTab(a, b) : b.termId < a.termId ? -1 : 1,
    )
    .map((p) => planView(p, plans, mainPlans));
}

function columnName(t: FourYearTerm): string {
  return t === "before" ? "Before UMD" : termLabel(t);
}

function entryView(e: FourYearWithoutGrades["entries"][number]) {
  switch (e.kind) {
    case "course":
      return {
        id: e.id,
        kind: e.kind,
        course: e.code,
        ...(e.credits === null ? {} : { credits: e.credits }),
        ...(e.transcript ? { fromTranscript: true } : {}),
        ...(e.details?.title ? { title: e.details.title } : {}),
      };
    case "wildcard":
      return {
        id: e.id,
        kind: e.kind,
        placeholder:
          e.wildcard.kind === "pattern"
            ? e.wildcard.pattern
            : `Any ${e.wildcard.code} course`,
        credits: e.credits,
      };
    case "credit":
      return {
        id: e.id,
        kind: e.kind,
        title: e.title,
        credits: e.credits,
        genEds: e.genEds,
        ...(e.countsAs ? { countsAs: e.countsAs } : {}),
      };
  }
}

/** One four-year plan by semester, in column order. No grades, ever. */
export function fourYearView(doc: FourYearWithoutGrades) {
  const columns = new Map<FourYearTerm, ReturnType<typeof entryView>[]>();
  for (const e of doc.entries) {
    const list = columns.get(e.term) ?? [];
    list.push(entryView(e));
    columns.set(e.term, list);
  }
  return {
    id: doc.id,
    name: doc.name,
    firstTerm: term(doc.firstTermId),
    updatedAt: doc.updatedAt,
    semesters: [...columns.entries()].map(([t, entries]) => ({
      term: t === "before" ? "before" : t,
      name: columnName(t),
      entries,
    })),
  };
}

/** The settings that change what an agent should suggest. */
export function settingsView(
  settings: SettingsDoc | null,
  plans: readonly Plan[],
) {
  const mainPlans: MainPlans = {};
  for (const { termId } of plans) {
    const main = mainPlanFor(termId, plans, settings?.mainPlans ?? {});
    if (main) mainPlans[termId] = main.id;
  }
  if (!settings) return { saved: false as const, mainPlans };
  return {
    saved: true as const,
    travel: settings.travel,
    mainPlans,
    blocks: settings.blocks.map((b) => ({
      term: term(b.termId),
      label: b.label,
      when: `${formatDays(b.days)} ${formatTimeRange(b.start, b.end)}`,
    })),
  };
}
