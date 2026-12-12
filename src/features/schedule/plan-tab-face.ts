// How a schedule's tab looks, with nothing that reacts: the scheduler's
// tabs (./plan-tabs) and the landing page's demo
// (~/features/marketing/story/screen) draw from this one module, so the demo
// can't drift from the app (the owner, review round 14). No tooltip here:
// the landing page's first load may not carry it (scripts/check-bundle.ts).

/**
 * The open schedule's tab: Rhea's active trigger, raised onto paper with a
 * small shadow (in dark, the field's edge), its name medium; the others
 * plain, with the weak gliding hover (docs/RULES.md, C4).
 */
export const PLAN_TAB_OPEN =
  "bg-raised shadow-sm ring-1 ring-fg/5 dark:bg-input/30 dark:ring-input";

/** A tab's name: medium on the open one, muted on the others. */
export function planTabWords(open: boolean): string {
  return open ? "font-medium" : "text-muted hover:text-fg";
}
