// How a schedule's tab looks, with nothing that reacts: the scheduler's
// tabs (./plan-tabs) and the landing page's demo
// (~/features/marketing/story/screen) draw from this one module, so the demo
// can't drift from the app (the owner, review round 14). No tooltip here:
// the landing page's first load may not carry it (scripts/check-bundle.ts).

/** The open schedule's tab: the hover's own fill, its name medium. */
export const PLAN_TAB_OPEN = "bg-hover-weak hover:bg-hover-weak";

/** A tab's name: medium on the open one, muted on the others. */
export function planTabWords(open: boolean): string {
  return open ? "font-medium text-fg" : "text-muted hover:text-fg";
}
