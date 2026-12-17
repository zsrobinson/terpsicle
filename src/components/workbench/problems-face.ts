import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import type { Severity } from "~/core/schema/problems";
import { TONE_FILL } from "~/lib/emphasis";

// How a problem count looks, with nothing that reacts: its tone and glyph,
// and the bar's chip. The scheduler's and Plan's bars (./status) and the
// landing page's demo (~/features/marketing/story/screen) draw from this one
// module, so the demo can't drift from the app (the owner, review round 14).
// No tooltip here: the landing page's first load may not carry it
// (scripts/check-bundle.ts).

/** Each tone's fill: red for an error, amber for warnings alone. */
export const PROBLEMS_TONE_CLASS = {
  error: TONE_FILL.error,
  warning: TONE_FILL.warn,
  none: "",
} as const;

/**
 * The bar's problem chip: a 28px pill as wide as what it says, on whole
 * pixels (docs/RULES.md, L6), with the kit's focus ring.
 */
export const PROBLEMS_CHIP_CLASS =
  "flex h-7 w-whole min-w-0 max-w-full items-center gap-1.5 rounded-2xl px-2.5 text-sm outline-hidden focus-visible:ring-3 focus-visible:ring-ring/30 max-[400px]:gap-1 max-[400px]:px-2";

/** A count's tone and glyph, the same in the bar and wherever it's quoted. */
export function problemsLook(counts: Record<Severity, number>) {
  const tone =
    counts.error > 0 ? "error" : counts.warning > 0 ? "warning" : "none";
  const Icon =
    tone === "error"
      ? CircleAlert
      : tone === "warning"
        ? TriangleAlert
        : counts.info > 0
          ? Info
          : CircleCheck;
  return { tone, Icon } as const;
}
