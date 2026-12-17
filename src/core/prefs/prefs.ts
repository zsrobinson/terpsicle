import type { CourseCode, SyncedPrefs } from "../schema";

// The other products' synced prefs (`SyncedPrefs`, docs/V2.md §5.1), read and
// changed. Each change returns the same object when nothing changed, so a
// save that changes nothing writes nothing.

/**
 * The browser's localStorage copy of the `prefs` settings row, which every
 * page reads (~/features/prefs/synced-prefs).
 */
export const PREFS_STORAGE_KEY = "terpsicle:prefs";

/**
 * The most courses whose room rules are remembered: a few years of courses.
 * Past it, the oldest go (any one still counts, so the rules stay closed).
 */
export const CHAT_RULES_SEEN_MAX = 200;

/** Whether you've closed Chat's room rules with "Got it" or a first post. */
export function chatRulesSeen(prefs: SyncedPrefs): boolean {
  // Once for all of Chat, not once a course: one acknowledgement, the
  // owner's Dec 9 note ("separate acknowledgement for each thing instead of
  // just one"). The list stays as it was stored, so any course's Got it
  // counts.
  return (prefs.chatRules?.seen.length ?? 0) > 0;
}

/**
 * Whether to show Chat's room rules, null while it can't be known yet:
 * "seen" only grows, so this device's copy saying so is final at once; "not
 * yet" waits for the account (`settled`), which may have closed them on
 * another device. A returning reader's room never moves for a card that
 * was never coming (review round 20: messages jumped 74px at 1.2s).
 */
export function chatRulesSeenNow(
  prefs: SyncedPrefs | null,
  settled: boolean,
): boolean | null {
  if (prefs === null) return null;
  if (chatRulesSeen(prefs)) return true;
  return settled ? false : null;
}

/** The prefs with these courses' room rules seen, newest last. */
export function withChatRulesSeen(
  prefs: SyncedPrefs,
  courseCodes: readonly CourseCode[],
): SyncedPrefs {
  const seen = prefs.chatRules?.seen ?? [];
  const added = [...new Set(courseCodes)].filter((c) => !seen.includes(c));
  if (added.length === 0) return prefs;
  return {
    ...prefs,
    chatRules: { seen: [...seen, ...added].slice(-CHAT_RULES_SEEN_MAX) },
  };
}
