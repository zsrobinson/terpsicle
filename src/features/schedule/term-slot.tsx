import { cn } from "cn";
import type { ReactNode } from "react";
import { RADIUS } from "~/ui/radius";
import { Skeleton } from "~/ui/skeleton";

// The scheduler's term in its bar before and after the terms arrive, in a
// module of its own so the router's loading bar (~/features/site/
// route-states) draws the same slot without the scheduler's stores.

/**
 * The term switcher's place: its size from the first paint (its skeleton,
 * or the frame snapshot's term, sits inside it), so the plans beside it
 * never move as the terms arrive (docs/PRODUCT-MODEL.md §2.2). Where the
 * snapshot kept the picker's width (~/lib/boot-hints, `data-boot-term-w`),
 * that, and once the picker is in (`filled`) the picker's own, so there's
 * no hole beside it and it gives its tag's room back when the schedule
 * tabs need it (./bar-room); on a first visit a fixed size, room for
 * "Spring ’27" until 1536px and "Spring 2027" from there, with its tag,
 * kept for the visit. It gives way only when the bar runs out of room: it
 * truncates rather than run under the status after it.
 */
export function TermSlot({
  className,
  filled = false,
  children,
}: {
  className?: string;
  /** The picker is in: its own width, where the snapshot had it. */
  filled?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      data-term-slot=""
      data-filled={filled ? "" : undefined}
      className={cn(
        "flex h-7 w-32 min-w-0 shrink items-center 2xl:w-44",
        filled
          ? "[:root[data-boot-term-w]_&]:w-auto"
          : "[:root[data-boot-term-w]_&]:w-(--boot-w-term)",
        className,
      )}
    >
      {children}
    </div>
  );
}

/**
 * The switcher's look (./term-switcher): Rhea's toggle at `sm` (a 28px
 * pill, `px-2.5`, `pr-1.5` beside its chevron; docs/RULES.md, R1), at most
 * its slot's width.
 */
export const TERM_TRIGGER = cn(
  "flex h-7 min-w-0 max-w-full items-center gap-1 px-2.5 has-data-[icon=inline-end]:pr-1.5 font-medium text-sm text-muted transition-colors hover:bg-hover hover:text-fg data-popup-open:bg-hover data-popup-open:text-fg [&_svg:not([class*='size-'])]:size-4",
  RADIUS.control,
);

/**
 * The term before the terms arrive: the frame snapshot's, drawn by CSS from
 * what the head script read before the first paint (~/lib/boot-hints), in
 * the switcher's own type, or a skeleton on a first visit. Nothing to
 * press yet, so not a button.
 */
export function TermPlaceholder({ failed = false }: { failed?: boolean }) {
  // The catalog didn't load (the canvas says so, with Try again): the slot
  // keeps its place, empty, rather than shimmer as if it were coming.
  if (failed) return null;
  return (
    <>
      <span
        aria-hidden="true"
        data-testid="term-placeholder"
        className={cn(
          TERM_TRIGGER,
          "pointer-events-none hidden [:root[data-boot-term]_&]:flex",
          "before:truncate before:content-(--boot-term-short) 2xl:before:content-(--boot-term)",
        )}
      />
      <Skeleton className="h-4 w-20 [:root[data-boot-term]_&]:hidden" />
    </>
  );
}
