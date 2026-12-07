import { z } from "zod";
import { CourseColorSchema } from "./local";
import { CourseCodeSchema, DeptCodeSchema } from "./primitives";

// Prefs that follow the person and belong to products other than Schedule
// (docs/V2.md §5.1), plus Schedule's hints you're done with: the settings
// doc's `prefs`, and the `prefs` settings row on the device. Local while
// signed out, the account's once signed in. Each product owns its own key;
// sync carries every key whole, known or not.

/** Courses whose chat room rules you've closed with "Got it". */
export const ChatRulesPrefsSchema = z.object({
  seen: z.array(CourseCodeSchema),
});
export type ChatRulesPrefs = z.infer<typeof ChatRulesPrefsSchema>;

/**
 * Home's setup callouts you've closed (`CalloutId`s in ~/core/home). Plain
 * strings, so a callout a newer build adds survives an older one.
 */
export const HomePrefsSchema = z.object({
  dismissed: z.array(z.string().min(1).max(40)).max(20),
});
export type HomePrefs = z.infer<typeof HomePrefsSchema>;

/**
 * Home's "Review your instructors" rows you've closed while reviews live on
 * PlanetTerp, which can't tell us what you reviewed there: `reviewedKey`s
 * (~/core/reviews), the newest last.
 */
export const ToReviewPrefsSchema = z.object({
  dismissed: z.array(z.string().min(1).max(160)).max(100),
});
export type ToReviewPrefs = z.infer<typeof ToReviewPrefsSchema>;

/**
 * Schedule's hints you're done with, closed with "Got it" or learned by
 * doing what they say (`HintId`s in ~/core/hints). Plain strings, so a hint
 * a newer build adds survives an older one.
 */
export const HintsPrefsSchema = z.object({
  dismissed: z.array(z.string().min(1).max(40)).max(20),
});
export type HintsPrefs = z.infer<typeof HintsPrefsSchema>;

/**
 * The most department colors kept: more departments than anyone's plan has.
 * `withDepartmentColor` drops the oldest past it, so a parse never fails on it.
 */
export const DEPARTMENT_COLORS_MAX = 60;

/**
 * Plan's department colors you picked, by department ("CMSC": "violet").
 * Departments you haven't picked get a default (`departmentColors` in
 * ~/core/four-year), which is why only picks are kept. Loose, with each
 * pref optional, so Plan prefs a newer build adds survive this one's saves.
 */
export const PlanPrefsSchema = z.looseObject({
  departmentColors: z
    .record(DeptCodeSchema, CourseColorSchema)
    .refine((colors) => Object.keys(colors).length <= DEPARTMENT_COLORS_MAX, {
      message: `At most ${DEPARTMENT_COLORS_MAX} department colors`,
    })
    .optional(),
});
export type PlanPrefs = z.infer<typeof PlanPrefsSchema>;

/**
 * Loose on purpose: a key this build doesn't know (a newer build's, another
 * product's) passes through untouched, so no build drops what it can't read.
 * That includes `todo`, where Todo's "Weeks start on" was kept until its
 * weeks became Monday's alone (docs/decisions.md, "Todo is one week"): an
 * account that has it still reads, and it's never read back. The same goes
 * for `ai`, Settings' "Show AI summaries" until Reviews dropped its AI
 * features.
 */
export const SyncedPrefsSchema = z.looseObject({
  chatRules: ChatRulesPrefsSchema.optional(),
  home: HomePrefsSchema.optional(),
  toReview: ToReviewPrefsSchema.optional(),
  plan: PlanPrefsSchema.optional(),
  hints: HintsPrefsSchema.optional(),
});
export type SyncedPrefs = z.infer<typeof SyncedPrefsSchema>;
