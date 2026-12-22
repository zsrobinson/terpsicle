import { cn } from "cn";
import type { TermTag as Tag } from "~/core/catalog/term-tag";

// One small tag, the same everywhere a term is named (docs/V2.md §5.5): one
// outline for both, Now in ink words and Next in muted ones (review round
// 17: an ink outline beside a hairline one read as two kinds of tag).
// Other terms get none, so the two that matter stand out.

const WORDS: Record<Tag, string> = { now: "Now", next: "Next" };

export function TermTag({
  tag,
  className,
}: {
  tag: Tag | null;
  className?: string;
}) {
  if (!tag) return null;
  // As tall as its words at any text size: 18px at the usual size.
  return (
    <span
      data-term-tag={tag}
      className={cn(
        "inline-flex h-[1.125rem] shrink-0 items-center rounded-md border px-1.5 font-normal text-xs leading-none",
        "border-hairline-strong",
        tag === "now" ? "text-fg" : "text-muted",
        className,
      )}
    >
      {WORDS[tag]}
    </span>
  );
}

/**
 * The main plan's mark: a small square in Schedule's red, beside the plan's
 * name wherever it's one of two or more (docs/V2.md §5.5). Decorative: the
 * words around it ("main plan") or its tab's label say what it means.
 */
export function MainPlanMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      data-main-plan-mark=""
      className={cn(
        "inline-block size-[7px] shrink-0 bg-product-schedule-line",
        className,
      )}
    />
  );
}
