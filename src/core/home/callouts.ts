import type { IsoDate, SyncedPrefs, TermId } from "../schema";

// Home's setup callouts (docs/V3.md §1.5; the owner, 2026-09-28: "a good
// way to drive adoption of those other features if we'd then have a
// callout to set them up from there"; docs/PRODUCT-MODEL.md §3, "/home":
// one at a time, decided before paint or on the next visit). For a product
// you haven't set up, one quiet card saying what you'd get there. Each one
// you close stays closed, on every device once you're signed in (a synced
// pref). Pure: the page gathers the facts and the date.

/** The setup callouts Home can show, one per thing to set up. */
export type SetupCalloutId =
  /** Todo: no ELMS calendar connected. */
  | "todo"
  /** Chat: nothing in any of your class chats yet. */
  | "chat"
  /** Schedule: no plan for the term you register for next. */
  | "next-term"
  /** Plan: no four-year plan. */
  | "plan";

/**
 * Every callout: the setup ones, and signed out, what signing in adds,
 * which stands in for the parts that need an account (Todo, Chat, and
 * Reviews where they're ours).
 */
export type CalloutId = SetupCalloutId | "sign-in";

const SETUP_CALLOUTS: readonly SetupCalloutId[] = [
  "todo",
  "chat",
  "next-term",
  "plan",
];

/** A remembered string that names a setup callout (storage is checked going in and out). */
export function isSetupCallout(value: unknown): value is SetupCalloutId {
  return SETUP_CALLOUTS.includes(value as SetupCalloutId);
}

/** What Home knows about what's set up. `null`: not known yet, so no callout. */
export type CalloutFacts = {
  /** Todo is on, and signed in: whether an ELMS calendar is connected. */
  todo: { connected: boolean | null } | null;
  /** Chat is on, and signed in: whether any of your rooms has a message. */
  chat: { active: boolean | null } | null;
  /** Plan is on: whether there's a four-year plan here. */
  plan: { hasPlan: boolean } | null;
  /** The term you register for next, and whether it has a plan with courses. */
  nextTerm: { termId: TermId; planned: boolean } | null;
  /** The term in session, if any. */
  now: TermId | null;
};

/**
 * Whether `today` is when UMD students plan `next`: from October for a
 * spring (its schedule's out and registration opens late in the month),
 * from March for a fall (registration is in April).
 */
export function inRegistrationSeason(today: IsoDate, next: TermId): boolean {
  const month = Number(today.slice(5, 7));
  if (next.endsWith("01")) return month >= 10;
  if (next.endsWith("08")) return month >= 3 && month <= 8;
  return false;
}

/**
 * The setup callouts that apply, most useful first. Registration season
 * puts the next term's plan first; in a term, ELMS's deadlines come next,
 * since they matter every week; then Chat; the four-year plan, a few times
 * a year, last. Anything you've closed is left out.
 */
export function setupCallouts(
  facts: CalloutFacts,
  dismissed: ReadonlySet<string>,
  today: IsoDate,
): SetupCalloutId[] {
  const scored: [SetupCalloutId, number][] = [];
  const next = facts.nextTerm;
  if (next && !next.planned)
    scored.push([
      "next-term",
      inRegistrationSeason(today, next.termId) ? 100 : 50,
    ]);
  if (facts.todo?.connected === false)
    scored.push(["todo", facts.now ? 90 : 40]);
  if (facts.chat?.active === false && facts.now) scored.push(["chat", 60]);
  if (facts.plan && !facts.plan.hasPlan) scored.push(["plan", 30]);
  return scored
    .filter(([id]) => !dismissed.has(id))
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id);
}

/**
 * Signed out, with signing in on: one callout for what signing in adds,
 * in place of the parts that need an account. Everything it reads is this
 * device's (the account's last answer and the prefs), so it's known before
 * the first paint.
 */
export function showsSignIn(
  account: { signedIn: boolean; signInOn: boolean },
  dismissed: ReadonlySet<string>,
): boolean {
  return !account.signedIn && account.signInOn && !dismissed.has("sign-in");
}

/**
 * The setup callout this visit shows: the one the last visit chose
 * (`remembered`), while it still applies. `candidates` is
 * `setupCallouts`' answer, or null while the facts are still coming in, when
 * the remembered one stands. A callout that only now applies waits for the
 * next visit, so nothing appears after the first paint.
 */
export function calloutThisVisit(
  remembered: unknown,
  candidates: readonly SetupCalloutId[] | null,
): SetupCalloutId | null {
  if (!isSetupCallout(remembered)) return null;
  if (candidates === null) return remembered;
  return candidates.includes(remembered) ? remembered : null;
}

/** Longest list of closed callouts kept: a few ids, room for later ones. */
export const DISMISSED_CALLOUTS_MAX = 20;

/** The callouts you've closed. */
export function dismissedCallouts(prefs: SyncedPrefs): ReadonlySet<string> {
  return new Set(prefs.home?.dismissed ?? []);
}

/** The prefs with a callout closed (or open again, for Undo); the same object when nothing changes. */
export function withCalloutDismissed(
  prefs: SyncedPrefs,
  id: CalloutId,
  dismissed: boolean,
): SyncedPrefs {
  const had = prefs.home?.dismissed ?? [];
  if (had.includes(id) === dismissed) return prefs;
  const next = dismissed
    ? [...had, id].slice(-DISMISSED_CALLOUTS_MAX)
    : had.filter((d) => d !== id);
  return { ...prefs, home: { ...prefs.home, dismissed: next } };
}
