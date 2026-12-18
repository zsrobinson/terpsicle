import { cn } from "cn";
import { initials } from "~/core/auth/initials";
import { RADIUS } from "~/ui/radius";

// Kept here too: callers and tests import it beside the mark.
export { initials };

/**
 * Someone's initials: in ink for you (the owner: black, not gray; paper in
 * dark), and `quiet` for everyone else in a chat, so yours read as you.
 * Terpsicle never shows or keeps profile pictures (docs/decisions.md), so
 * this is everyone's mark. Decorative: the name is always next to it.
 * `data-private` keeps it out of analytics (docs/ANALYTICS.md "Privacy").
 */
export function Avatar({
  name,
  size = "sm",
  quiet = false,
}: {
  name: string;
  size?: "sm" | "md" | "lg";
  /** Someone else, where your own are beside theirs. */
  quiet?: boolean;
}) {
  const box =
    size === "lg"
      ? "size-12 text-sm"
      : size === "md"
        ? "size-8 text-xs"
        : "size-6 text-2xs";
  return (
    <span
      aria-hidden="true"
      data-private=""
      className={cn(
        "flex shrink-0 items-center justify-center font-medium",
        quiet ? "bg-hover text-fg" : "bg-accent text-accent-fg",
        RADIUS.dot,
        box,
      )}
    >
      {initials(name)}
    </span>
  );
}
