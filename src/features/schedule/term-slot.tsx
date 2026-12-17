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
 * tabs need it (./bar-room). On a first visit, with no snapshot, at least
 * the width of the default term as the picker draws it, set in the page's
 * own font (`TermSizer`, unseen, in the same grid cell as what the slot
 * holds), for the whole visit: so it never shrinks under the plans when a
 * narrower term comes (a shared link's read-only term) or nothing does
 * (the catalog failed), and a wider one is still whole (review rounds 10
 * and 11: a fixed 161px, measured in Geist, cut "Spring 2027" in the
 * fallback font; sized by the placeholder alone, the slot collapsed 127px
 * when the catalog failed). A shared link's visit (`data-boot-shared`)
 * sizes it to the default term read-only, with no chevron, and only until
 * the term is in, which then fits it, so no hole is left before the slash
 * (review round 13). It gives way only when the bar runs out of room: it
 * truncates rather than run under the status after it.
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
        "grid h-7 w-whole min-w-0 shrink grid-cols-[minmax(0,auto)] items-center",
        filled
          ? "[:root[data-boot-term-w]_&]:w-auto"
          : "[:root[data-boot-term-w]_&]:w-(--boot-w-term)",
        className,
      )}
    >
      <TermSizer />
      {/* The slot's own height, whatever it holds: a skeleton's 16px box
          growing to the picker's 28px moved it (round 12, Screens). */}
      <div className="flex h-7 min-w-0 items-center [grid-area:1/1]">
        {children}
      </div>
    </div>
  );
}

/**
 * A first visit's: the default term as the picker draws it, unseen, so its
 * slot is at least that wide in this page's font (TermSlot). Its words
 * are `DEFAULT_TERM`'s, in the term's fold, as the picker's.
 */
function TermSizer() {
  return (
    <span
      aria-hidden="true"
      data-testid="term-sizer"
      className={cn(
        TERM_TRIGGER,
        "invisible hidden [grid-area:1/1] [:root:not([data-boot-term-w]):not([data-boot-shared])_&]:flex",
        // A shared link's: the read-only term's shape (no chevron, the
        // padding the same each side), and only until the term is in,
        // which then fits its slot exactly, so there's no hole beside it
        // (review round 13: 34px before the slash).
        "[:root:not([data-boot-term-w])_[data-term-slot]:not([data-filled])_&]:flex [:root[data-boot-shared]_&]:pr-2.5",
      )}
    >
      {/* Its words drawn by CSS, as the snapshot's term is: no text in
          the page to find or read twice. */}
      <span
        data-words={DEFAULT_TERM.short}
        className="hidden max-lg:inline [:root[data-bar-term]_&]:inline whitespace-nowrap before:content-[attr(data-words)]"
      />
      <span
        data-words={DEFAULT_TERM.name}
        className="inline max-lg:hidden [:root[data-bar-term]_&]:hidden whitespace-nowrap before:content-[attr(data-words)]"
      />
      <span
        data-words={DEFAULT_TERM.tag}
        className={cn(
          "inline-flex h-[18px] shrink-0 items-center border px-1.5 font-normal text-xs leading-none before:content-[attr(data-words)] [:root[data-bar-term~='2']_&]:hidden",
          RADIUS.control,
        )}
      />
      <ChevronDown
        data-icon="inline-end"
        aria-hidden="true"
        className="[:root[data-boot-shared]_&]:hidden"
      />
    </span>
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
 * the switcher draws it: its name, its Now or Next tag and the chevron
 * (at every width), each where the switcher has them, so it's the picker's own size; or a
 * skeleton on a first visit. Nothing to press yet, so not a button.
 */
export function TermPlaceholder({ failed = false }: { failed?: boolean }) {
  // The catalog didn't load (the canvas says so, with Try again): the slot
  // keeps its place, empty (its sizer, TermSlot), rather than shimmer as if
  // it were coming.
  if (failed) return null;
  return (
    <>
      <span
        aria-hidden="true"
        data-testid="term-placeholder"
        className={cn(
          TERM_TRIGGER,
          // Not on a shared link's visit: the snapshot's term is this
          // browser's own, not the link's.
          "pointer-events-none hidden [:root[data-boot-term]:not([data-boot-shared])_&]:flex",
        )}
      >
        <span className="min-w-0 truncate whitespace-nowrap before:content-(--boot-term) max-lg:before:content-(--boot-term-short) [:root[data-bar-term]_&]:before:content-(--boot-term-short)" />
        {/* TermTag's look, its word from the snapshot; gone at the term's
            second fold, as the switcher's (./bar-room). */}
        <span
          className={cn(
            "hidden h-[18px] shrink-0 items-center border border-hairline-strong px-1.5 font-normal text-muted text-xs leading-none",
            RADIUS.control,
            "[:root[data-boot-term-tag]:not([data-bar-term~='2'])_&]:inline-flex",
            "[:root[data-boot-term-tag=now]_&]:border-fg [:root[data-boot-term-tag=now]_&]:text-fg",
            "[:root[data-boot-term-tag=now]_&]:before:content-['Now'] [:root[data-boot-term-tag=next]_&]:before:content-['Next']",
          )}
        />
        {/* Its chevron at every width, as the switcher's. */}
        <ChevronDown data-icon="inline-end" aria-hidden="true" />
      </span>
      {/* A first visit's: a skeleton where the picker's words will be,
          at its padding, over its slot's sizer (TermSlot). */}
      {/* On a shared link's, it takes no room of its own: the slot is its
          sizer's, the read-only term's, which can be narrower. */}
      <span className="flex items-center overflow-hidden px-2.5 [:root[data-boot-shared]_&]:w-0 [:root[data-boot-shared]_&]:min-w-full [:root[data-boot-term]:not([data-boot-shared])_&]:hidden">
        <Skeleton className="h-4 w-20 shrink" />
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
