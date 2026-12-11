import { cn } from "cn";
import { ChevronDown } from "lucide-react";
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
 * tabs need it (./bar-room). On a first visit, with no snapshot, the
 * width of the default term as the picker draws it, set in the page's own
 * font (`TermPlaceholder`'s unseen sizer), so the picker lands at its own
 * size whichever font the page has: a fixed 161px, measured in Geist, cut
 * "Spring 2027" beside free room where a first visit drew its fallback
 * font (review rounds 9 and 10). It gives way only when the bar runs out
 * of room: it truncates rather than run under the status after it.
 */
export function TermSlot({
  className,
  filled = false,
  children,
  ...data
}: {
  className?: string;
  /** The term list is in, for tests. */
  "data-terms"?: string;
  /** The picker is in: its own width. */
  filled?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      data-term-slot=""
      data-filled={filled ? "" : undefined}
      {...data}
      className={cn(
        "flex h-7 w-whole min-w-0 shrink items-center",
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
 * pill, `px-2.5`, `pr-1.5` beside its chevron; docs/RULES.md, R1), with
 * the kit's focus ring, at most its slot's width.
 */
export const TERM_TRIGGER = cn(
  "flex h-7 w-whole min-w-0 max-w-full items-center gap-1 px-2.5 [:root:not([data-boot-term-w])_[data-term-slot]_&]:w-full has-data-[icon=inline-end]:pr-1.5 font-medium text-sm text-muted outline-hidden transition-colors hover:bg-hover hover:text-fg focus-visible:ring-3 focus-visible:ring-ring/30 data-popup-open:bg-hover data-popup-open:text-fg [&_svg:not([class*='size-'])]:size-4",
  RADIUS.control,
);

/**
 * The term a first visit's picker draws, for its slot's size before the
 * terms arrive: the term students are registering for. Kept beside the
 * slot it sizes; when the registering term moves on, so does this.
 */
const DEFAULT_TERM = {
  name: "Spring 2027",
  short: "Spring ’27",
  tag: "Next",
} as const;

/**
 * The term before the terms arrive: the frame snapshot's, drawn by CSS from
 * what the head script read before the first paint (~/lib/boot-hints), as
 * the switcher draws it: its name, its Now or Next tag and the chevron,
 * each where the switcher has them, so it's the picker's own size; or a
 * skeleton on a first visit. Nothing to press yet, so not a button.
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
        )}
      >
        <span className="min-w-0 truncate whitespace-nowrap before:content-(--boot-term-short) 2xl:before:content-(--boot-term)" />
        {/* TermTag's look, its word from the snapshot; gone at level 5,
            as the switcher's (./bar-room). */}
        <span
          className={cn(
            "hidden h-[18px] shrink-0 items-center border border-hairline-strong px-1.5 font-normal text-muted text-xs leading-none",
            RADIUS.control,
            "[:root[data-boot-term-tag]:not([data-bar-crowd~='5'])_&]:inline-flex",
            "[:root[data-boot-term-tag=now]_&]:border-fg [:root[data-boot-term-tag=now]_&]:text-fg",
            "[:root[data-boot-term-tag=now]_&]:before:content-['Now'] [:root[data-boot-term-tag=next]_&]:before:content-['Next']",
          )}
        />
        {/* Below 1536px a tagged term ends at its tag, as the switcher. */}
        <ChevronDown
          data-icon="inline-end"
          aria-hidden="true"
          className="[:root[data-boot-term-tag]:not([data-bar-crowd~='5'])_&]:max-2xl:hidden"
        />
      </span>
      {/* A first visit's: the default term as the picker will draw it,
          unseen, under the skeleton, so the slot is that wide in this
          page's font (TermSlot). Its words are `DEFAULT_TERM`'s. */}
      <span className="grid items-center [:root[data-boot-term]_&]:hidden">
        <span
          aria-hidden="true"
          data-testid="term-sizer"
          className={cn(TERM_TRIGGER, "invisible [grid-area:1/1]")}
        >
          <span className="whitespace-nowrap 2xl:hidden">
            {DEFAULT_TERM.short}
          </span>
          <span className="hidden whitespace-nowrap 2xl:inline">
            {DEFAULT_TERM.name}
          </span>
          <span
            className={cn(
              "inline-flex h-[18px] shrink-0 items-center border px-1.5 font-normal text-xs leading-none [:root[data-bar-crowd~='5']_&]:hidden",
              RADIUS.control,
            )}
          >
            {DEFAULT_TERM.tag}
          </span>
          <ChevronDown
            data-icon="inline-end"
            aria-hidden="true"
            className="max-2xl:hidden [:root[data-bar-crowd~='5']_&]:block"
          />
        </span>
        {/* At the picker's own padding, where its words will be. */}
        <span className="flex items-center px-2.5 [grid-area:1/1]">
          <Skeleton className="h-4 w-20" />
        </span>
      </span>
    </>
  );
}

/**
 * The schedule tabs before this browser's schedules are read: one tab's
 * box, 28px tall and as wide as the tabs last were (the frame snapshot's
 * `--boot-w-plans`), or on a first visit as wide as its one new "Schedule
 * A" tab, so what replaces it is its own size (review round 9: a 64×16
 * bar, then a 117×28 tab). The scheduler's bar's (./plan-tabs) and the
 * router's loading bar's.
 */
export function PlanTabsPlaceholder() {
  return (
    <Skeleton
      data-testid="plan-tabs-placeholder"
      className="h-7 w-[var(--boot-w-plans,117px)] max-w-full shrink-0"
    />
  );
}
