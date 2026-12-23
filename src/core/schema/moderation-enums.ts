import { z } from "zod";

// Moderation's enums that a route's search params (`/admin/decisions`) or
// another area's schemas check, apart from ./moderation so they don't load
// every moderation schema with each page (scripts/check-bundle.ts).

export const ModerationKindSchema = z.enum(["review", "chat"]);
export type ModerationKind = z.infer<typeof ModerationKindSchema>;

/** Labels the policy model scores from 0 to 1. */
export const PolicyLabelSchema = z.enum([
  "academic-integrity",
  "targets-person",
  "personal-info",
  "misconduct-claim",
  "spam",
  "off-topic",
]);
export type PolicyLabel = z.infer<typeof PolicyLabelSchema>;

export const ReasonCodeSchema = z.enum([
  // rules (src/core/moderation)
  "empty",
  "too-short",
  "too-long",
  "link",
  "cheating-site",
  "email",
  "phone",
  "address",
  "uid",
  "asks-for-answers",
  "shares-answers",
  "code-paste",
  "slur",
  "blocked-word",
  "insult",
  // Llama Guard, one per category
  "violence",
  "crime",
  "sex-crime",
  "child-safety",
  "defamation",
  "specialized-advice",
  "privacy",
  "intellectual-property",
  "weapons",
  "hate",
  "self-harm",
  "sexual",
  "elections",
  "code-abuse",
  /** Llama Guard said unsafe but named no category we know. */
  "unsafe",
  // the policy model (PolicyLabel)
  ...PolicyLabelSchema.options,
  // system
  "model-unavailable",
  "daily-cap",
  /** Reviews: more new reviews of one instructor in a day than usual (V2 §7.4). */
  "burst",
  // reports (V2 §9.3)
  "reported",
  // admin
  "admin",
  "undo",
  /** The owner also stopped the item's author writing for a while (V2 §10). */
  "author-stopped",
]);
export type ReasonCode = z.infer<typeof ReasonCodeSchema>;

export const DecisionStageSchema = z.enum([
  "rules",
  "model",
  "human",
  "reports",
]);
export type DecisionStage = z.infer<typeof DecisionStageSchema>;

/** V2's verdicts. `restore` and `hide` are for reports (Reviews, Chat). */
export const StoredVerdictSchema = z.enum([
  "allow",
  "hold",
  "reject",
  "remove",
  "restore",
  "hide",
]);
export type StoredVerdict = z.infer<typeof StoredVerdictSchema>;
