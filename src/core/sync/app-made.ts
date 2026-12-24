import type { Plan } from "../schema";

// Which plans the app made on its own, so that a term someone opened has one.
// They aren't worth a place on the account, and go when its plans arrive
// (V2 §5.3, §5.4). A small module: the scheduler's first load needs it, and
// none of the rest of sync.

// "Plan A" was the default before schedules were called schedules.
const DEFAULT_NAME = /^(?:Schedule|Plan) [A-Z]+$/;

/** A plan nobody has touched: a default name ("Schedule A") and no courses. */
export function isUntouchedPlan(plan: Plan): boolean {
  return plan.courses.length === 0 && DEFAULT_NAME.test(plan.name);
}

/** Whether `a` was made in the same term before `b`. */
function madeBefore(a: Plan, b: Plan): boolean {
  return (
    a.termId === b.termId &&
    a.id !== b.id &&
    (a.createdAt === b.createdAt
      ? a.order < b.order
      : a.createdAt < b.createdAt)
  );
}

/**
 * An untouched plan the app made. It makes one only in a term with none, so
 * it's the first of its term's `plans`; an empty one added later is the
 * person's ("New schedule"). `plans`: this device's, without any that only
 * just arrived from the account.
 */
export function isAppMadePlan(plan: Plan, plans: readonly Plan[]): boolean {
  return isUntouchedPlan(plan) && !plans.some((p) => madeBefore(p, plan));
}

/**
 * Whether the app made this plan between `prev` and `next`. One older than
 * what was there is back by Undo, and the account may have deleted it.
 */
export function appJustMade(
  plan: Plan,
  prev: readonly Plan[],
  next: readonly Plan[],
): boolean {
  return (
    isAppMadePlan(plan, next) &&
    !prev.some((p) => p.id === plan.id || madeBefore(plan, p))
  );
}
