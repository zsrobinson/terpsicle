import type { Plan, Problem, RailTab, SyncedPrefs } from "../schema";

// Schedule's hints (21B, the owner's pick, 2026-12-07): one short line in
// the canvas hint's place, the first time something worth knowing comes up,
// with "Got it". Never a tour: at most one shows, never beside the first
// visit's card (an empty plan gets none), and never over what the canvas is
// already saying. A hint is gone for good once you close it or do what it
// says, on every device once you're signed in (a synced pref). Pure: the
// calendar gathers the facts.

/** The hints, most pressing first: the first one that applies shows. */
export const HINT_IDS = ["overlap", "walk", "class", "register"] as const;

/**
 * One hint, by the moment it's for:
 * - `overlap`: two things on the week overlap; Problems says which.
 * - `walk`: a walk pill sits between two classes; it opens the route.
 * - `class`: a class is on the week; clicking it gives its tools.
 * - `register`: a plan that looks ready; Register is where you check off
 *   what you've registered for.
 */
export type HintId = (typeof HINT_IDS)[number];

/** Placed courses before Register is worth pointing at: most of a term's load. */
export const REGISTER_HINT_COURSES = 3;

/** What the calendar knows when it decides whether to say anything. */
export type HintFacts = {
  /** The plan on screen. */
  plan: Plan;
  /** Someone else's plan (a shared link): nothing to learn there. */
  readOnly: boolean;
  /** The plan's problems, once they're checked; null while they're checked. */
  problems: readonly Problem[] | null;
  /** One of its classes meets at a set time, so it's drawn on the week. */
  classOnWeek: boolean;
  /** A walk pill is drawn between two classes. */
  walkPill: boolean;
  /**
   * The canvas is already saying something (a course's sections, a
   * previewed plan, Search's or Generate's hint), which matters more.
   */
  canvasBusy: boolean;
};

/** Courses with a section in the plan. */
function placedCount(plan: Plan): number {
  return plan.courses.filter((c) => c.sectionCode !== null).length;
}

/**
 * The one hint to show, or null. An empty plan has the first visit's card
 * instead; a plan still being checked waits, so an overlap found a moment
 * later doesn't swap the hint under the reader.
 */
export function chooseHint(
  facts: HintFacts,
  dismissed: ReadonlySet<string>,
): HintId | null {
  if (facts.readOnly || facts.canvasBusy || facts.problems === null)
    return null;
  const placed = placedCount(facts.plan);
  if (placed === 0) return null;
  const applies: Record<HintId, boolean> = {
    overlap: facts.problems.some((p) => p.kind === "overlap"),
    walk: facts.walkPill,
    class: facts.classOnWeek,
    register:
      placed >= REGISTER_HINT_COURSES &&
      (facts.plan.registered?.length ?? 0) === 0,
  };
  return HINT_IDS.find((id) => applies[id] && !dismissed.has(id)) ?? null;
}

/** Where the scheduler is, and what the plan says, for `hintsDone`. */
export type HintProgress = {
  tab: RailTab;
  /** What's drilled into over the tab, if anything. */
  drill:
    | "course"
    | "connection"
    | "block"
    | "walk-settings"
    | "generated-plan"
    | null;
  plan: Plan | null;
};

/**
 * Hints whose advice you've taken: Problems opened, a walk's details
 * opened, Register opened or a class marked Registered there. `class` is
 * done by a click on a class, which the calendar reports itself.
 */
export function hintsDone({ tab, drill, plan }: HintProgress): HintId[] {
  const done: HintId[] = [];
  if (tab === "problems") done.push("overlap");
  if (drill === "connection") done.push("walk");
  if (tab === "register" || (plan?.registered?.length ?? 0) > 0)
    done.push("register");
  return done;
}

/** Longest list of finished hints kept: a few ids, room for later ones. */
export const DISMISSED_HINTS_MAX = 20;

/** The hints you're done with. */
export function dismissedHints(prefs: SyncedPrefs): ReadonlySet<string> {
  return new Set(prefs.hints?.dismissed ?? []);
}

/** The prefs with these hints done; the same object when nothing changes. */
export function withHintsDismissed(
  prefs: SyncedPrefs,
  ids: readonly HintId[],
): SyncedPrefs {
  const had = prefs.hints?.dismissed ?? [];
  const added = [...new Set(ids)].filter((id) => !had.includes(id));
  if (added.length === 0) return prefs;
  return {
    ...prefs,
    hints: { dismissed: [...had, ...added].slice(-DISMISSED_HINTS_MAX) },
  };
}
