import type { DeptCode } from "../schema";
import { withoutNicknames } from "./nicknames";

/** "CMSC", "CMSC3", "CMSC351", "CMSC351H", and "CMSC4XX"'s pattern. */
const CODE = /^([A-Z]{4})(?:\d{1,3}[A-Z]?|\d{1,2}X{1,2})?$/;

/**
 * The department a search names, when a code is all it says ("cmsc351",
 * "cs 216", "math"): its own courses, in code order, are the top of what the
 * whole term would find, so they can show before the rest of the term is in.
 * Null for words, which any department's titles may have.
 */
export function deptAsked(
  query: string,
  depts: { has: (dept: DeptCode) => boolean },
): DeptCode | null {
  const words = query.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const code = (withoutNicknames(words) ?? words).join("").toUpperCase();
  const dept = CODE.exec(code)?.[1];
  return dept && depts.has(dept) ? dept : null;
}
