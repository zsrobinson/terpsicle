import { cn } from "cn";
import { Route } from "lucide-react";
import type { CSSProperties } from "react";
import { PROBLEM_ICON } from "~/components/problem-icons";
import { RADIUS } from "~/ui/radius";

// How a walk looks on the week, with nothing that reacts: its icon and tone
// for each verdict, and the tight walk's badge in its class's bottom-right
// corner. The
// calendar's pill and badge (./entries) and the landing page's demo
// (~/features/marketing/story/week) draw from this one module, so the demo
// can't drift from the app (the owner, review round 14). No tooltip or
// popover here: the landing page's first load may not carry them
// (scripts/check-bundle.ts).

/** Each verdict's icon, as Problems draws it. */
export const VERDICT_ICON = {
  ok: Route,
  tight: PROBLEM_ICON["tight-connection"],
  insufficient: PROBLEM_ICON["not-enough-time"],
  unknown: Route,
  "no-route": Route,
} as const;

/** Each verdict's border and words, in Problems' tones. */
export const PILL_TONE = {
  ok: "border-hairline text-muted",
  tight: "border-warn/50 text-warn",
  insufficient: "border-error/60 text-error",
  unknown: "border-hairline text-faint",
  "no-route": "border-hairline text-faint",
} as const;

/** The badge's box, as the calendar's (./entries) and the demo's draw it. */
export const WALK_BADGE_CLASS = cn(
  "absolute flex items-center justify-center shadow-xs",
  RADIUS.control,
);

/**
 * A walk badge's fill: Problems' tone, solid, as the rail's
 * Problems count is, so it reads on a wide week (owner, review round 15:
 * the 16px ivory dot was easy to miss at 1920).
 */
export const BADGE_TONE = {
  tight: "bg-warn text-bg",
  insufficient: "bg-error text-bg",
} as const;

/**
 * A tight or not-enough walk's badge, as a picture: its box, tone and icon.
 * The calendar renders it as its button (`render`); the demo as it is.
 */
export function WalkBadgeFace({
  verdict,
  className,
  style,
}: {
  verdict: "tight" | "insufficient";
  className?: string;
  style?: CSSProperties;
}) {
  const Icon = VERDICT_ICON[verdict];
  return (
    <span
      data-walk="badge"
      data-verdict={verdict}
      className={cn(WALK_BADGE_CLASS, BADGE_TONE[verdict], className)}
      style={style}
    >
      <Icon size={10} aria-hidden="true" />
    </span>
  );
}
