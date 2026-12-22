import { Link, type LinkProps } from "@tanstack/react-router";
import { cn } from "cn";
import { ChevronLeft } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { buttonVariants } from "./button";
import { watchPageTitle } from "./page-title";
import { WithTooltip } from "./tooltip";

// The top of every page and panel (docs/COHESION.md §1.4): a title, one
// status line, a view switch and actions, with one Back. Same slots at both
// sizes, so a page and a panel read alike.

/** Where Back goes: a route, named for the person ("Reviews", "Settings"). */
export interface BackTo {
  label: string;
  to: LinkProps["to"];
  search?: LinkProps["search"];
  params?: LinkProps["params"];
}

/** Back's look, as a link or a button. */
const BACK =
  "-ml-1 inline-flex w-fit items-center gap-0.5 font-medium text-muted text-xs transition-colors hover:text-fg max-md:-my-3 max-md:py-3";

/**
 * The one back affordance: a chevron and the name of where you came from,
 * never a trail. On phones its target grows to 44px without moving anything.
 * Its tooltip says where it goes ("Back to Todo").
 */
export function BackLink({
  label,
  to,
  search,
  params,
  iconOnPhone = false,
  className,
}: BackTo & {
  /**
   * A panel's header on a phone: the chevron alone (its tooltip and name
   * still say where), so the title beside it keeps the room.
   */
  iconOnPhone?: boolean;
  className?: string;
}) {
  return (
    <WithTooltip label={`Back to ${label}`}>
      <Link
        to={to}
        search={search}
        params={params}
        aria-label={iconOnPhone ? `Back to ${label}` : undefined}
        className={cn(
          BACK,
          iconOnPhone && "max-md:-ml-3 max-md:w-11 max-md:justify-center",
          className,
        )}
      >
        <ChevronLeft
          size={14}
          aria-hidden="true"
          className={iconOnPhone ? "max-md:size-5" : undefined}
        />
        <span className={iconOnPhone ? "max-md:hidden" : undefined}>
          {label}
        </span>
      </Link>
    </WithTooltip>
  );
}

/**
 * A sidebar's Back, for one that follows history rather than a route (the
 * scheduler's drill-ins go back to wherever you came from): the kit's
 * ghost button at the bar's 28px, a control like the panel header's
 * others, its words starting where the panel's text does (review round
 * 10: a 16px line of words at y = 63.5).
 */
export function BackButton({
  className,
  children,
  ...props
}: ComponentProps<"button"> & {
  /** Where Back goes: "Search", or `<span class="ident">CMSC351</span>`. */
  children: ReactNode;
}) {
  // The rest (and `ref`) reach the button, so a tooltip can wrap it.
  return (
    <button
      type="button"
      {...props}
      className={cn(
        buttonVariants({ variant: "ghost", size: "sm" }),
        "-ml-2 w-whole justify-start gap-0.5 px-2 text-muted max-md:min-h-7",
        className,
      )}
    >
      <ChevronLeft size={14} className="shrink-0" aria-hidden="true" />
      {children}
    </button>
  );
}

/**
 * The page's `h1` at each size: a step over its sections' titles
 * (`PAGE_SECTION_TITLE`), which `src/components/design-tokens.test.ts` checks.
 */
export const PAGE_TITLE = {
  page: "emph-title text-lg",
  reading: "emph-title text-xl",
} as const;

/**
 * A reading page's one meta line over its title (`PageHeader` `eyebrow`,
 * or a block inside the title when it names the page, as a course's code
 * does): 12px, muted.
 */
export const PAGE_EYEBROW = "emph-meta block";

/**
 * Every panel header's height, in px: a tool's, a drill-in's Back bar. The
 * canvas's header (the calendar's day names) takes the same, so their rules
 * line up across the sheet.
 */
export const PANEL_HEADER_HEIGHT = 48;

/** `PANEL_HEADER_HEIGHT` as a class, with the rule under it. */
// `pb-px`: the rule takes a pixel of the 48, and what's centred in the 46
// over it sits on whole pixels (a 28px control at y = 9, not 9.5).
export const PANEL_HEADER_ROW = "h-12 shrink-0 border-hairline border-b pb-px";

/**
 * A title with facts after it: it starts at its floor (128px, which beside a
 * "Main" tag is about 8 characters and an ellipsis) and grows to its own
 * width before a later fact gets any room. A title shorter than the floor is
 * its own width.
 */
const TITLE_BESIDE_FACTS = "max-w-max shrink-0 grow-[9999] basis-32";

/** A panel header's facts: the first `keep` whole, the rest where there's room. */
function HeaderFacts({
  facts,
  keep,
}: {
  facts: readonly ReactNode[];
  keep: number;
}) {
  const rest = facts.slice(keep);
  const fact = (value: ReactNode, i: number) => (
    <span key={i} className="whitespace-pre">
      {i > 0 ? " · " : null}
      {value}
    </span>
  );
  return (
    // The two parts are the title's own flex neighbours, so the three share
    // the line's room between them.
    <div className="emph-meta contents">
      <span data-header-facts="kept" className="shrink-0 whitespace-pre">
        {facts.slice(0, keep).map(fact)}
      </span>
      {rest.length > 0 ? (
        // One line of a wrapping row, the rest clipped. The first item, a
        // zero-width space, makes the first fact wrap away too where even it
        // doesn't fit.
        <span
          data-header-facts="rest"
          className="-ml-2 flex h-4 min-w-0 max-w-max grow basis-0 flex-wrap overflow-hidden before:w-0 before:content-['\200b']"
        >
          {rest.map((value, i) => fact(value, i + keep))}
        </span>
      ) : null}
    </div>
  );
}

/**
 * - `page`: the page's `h1` at 18/24 semibold, a 12px status line under it,
 *   the view switch and actions at the right, a hairline under it all. On
 *   phones it stacks: title and status, then the switch and actions in a row.
 * - `panel`: the 48px panel header (`PanelHeader`), one line in every
 *   product: an `h2` at 16px, its 12px status after it, actions at the right
 *   and level with them, and a view switch under it all. A status in words
 *   is cut before the title; of its `facts`, the first is never cut.
 * - `reading`: a reading page's (`ProductPage` width `text` or `wide`): an
 *   optional 12px meta line, the `h1` at 20/28 semibold with the actions
 *   centred on its line at the right, one muted 14px line under it, and no
 *   rule. Back sits in the page's top padding from a tablet up, so a
 *   sub-page's title is on the same line as every other page's; on a
 *   phone it's over the title.
 *
 * At most one filled button in `actions`; the rest ghost.
 */
export function PageHeader({
  title,
  status,
  facts,
  keep = 1,
  back,
  views,
  actions,
  size = "page",
  eyebrow,
  lead,
  className,
}: {
  title: ReactNode;
  /** One line of facts: counts, freshness, at most one cross-link. */
  status?: ReactNode;
  /**
   * `panel` only, in place of `status`: counts after the title, joined by
   * " · ". What gives way, in order: the later facts, each whole or out of
   * sight; then the title, down to its floor. The first `keep` are never cut.
   */
  facts?: readonly ReactNode[];
  /** How many of `facts` are never cut. */
  keep?: number;
  back?: BackTo;
  /** A `ViewSwitch`. */
  views?: ReactNode;
  actions?: ReactNode;
  size?: "page" | "panel" | "reading";
  /** `reading`: what the page is ("Instructor"), over the title. */
  eyebrow?: ReactNode;
  /**
   * `panel` only: a `BackButton` before the title, for a view of the panel
   * that steps back within it (Generate's results: "‹ Edit").
   */
  lead?: ReactNode;
  className?: string;
}) {
  if (size === "reading")
    return (
      <header
        data-slot="page-header"
        className={cn("relative flex shrink-0 flex-col gap-3", className)}
      >
        <div className="flex min-w-0 flex-col gap-1">
          {back ? (
            <BackLink
              {...back}
              className="mb-1 md:absolute md:bottom-full md:mb-1.5"
            />
          ) : null}
          {eyebrow ? <div className={PAGE_EYEBROW}>{eyebrow}</div> : null}
          {/* The actions on the title's own line, centred on it, at the
              frame's right edge, while the title keeps 8rem beside them;
              past that (a 320px phone at 200% text) they go under it, rather
              than off the page's edge, and a button wider than the page
              wraps its words. */}
          <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-3">
            <h1
              ref={watchPageTitle}
              className={cn(PAGE_TITLE.reading, "min-w-0 flex-1 basis-32")}
            >
              {title}
            </h1>
            {actions ? (
              <div className="flex min-w-0 max-w-full shrink-0 items-center gap-2">
                {actions}
              </div>
            ) : null}
          </div>
          {status ? (
            <div className="emph-secondary text-pretty text-sm">{status}</div>
          ) : null}
        </div>
        {views ? <div className="min-w-0">{views}</div> : null}
      </header>
    );
  if (size === "panel")
    return (
      <>
        <div
          // The gate's panel-anatomy check finds the header by this and
          // holds it to 48px on phones (docs/QUALITY-GATE.md).
          data-panel-header=""
          className={cn(
            // One height with a status or without, at every size.
            "flex items-center gap-2 px-4",
            PANEL_HEADER_ROW,
            className,
          )}
        >
          {back ? <BackLink {...back} iconOnPhone /> : null}
          {lead}
          {/* One line, so the title is level with the actions and stays put
              as you switch tools, a status after it or none. */}
          <div className="flex min-w-0 flex-1 items-baseline gap-2">
            <h2
              className={cn(
                "emph-title truncate text-base leading-5",
                facts?.length
                  ? TITLE_BESIDE_FACTS
                  : // Alone it has the line (a rename's field fills it).
                    status
                    ? "max-w-full shrink-0"
                    : "min-w-0 flex-1",
              )}
            >
              {title}
            </h2>
            {facts?.length ? (
              <HeaderFacts facts={facts} keep={keep} />
            ) : status ? (
              <div className="emph-meta min-w-0 truncate">{status}</div>
            ) : null}
          </div>
          {actions}
        </div>
        {views ? (
          <div className="shrink-0 border-hairline border-b px-4 py-2">
            {views}
          </div>
        ) : null}
      </>
    );
  return (
    <header
      data-slot="page-header"
      className={cn(
        "flex shrink-0 flex-col gap-3 border-hairline border-b pb-3 md:flex-row md:items-end md:justify-between md:gap-4",
        className,
      )}
    >
      <div className="flex min-w-0 flex-col gap-0.5">
        {back ? <BackLink {...back} className="mb-1" /> : null}
        <h1 ref={watchPageTitle} className={PAGE_TITLE.page}>
          {title}
        </h1>
        {status ? (
          <div className="emph-meta flex flex-wrap items-center gap-1.5">
            {status}
          </div>
        ) : null}
      </div>
      {views || actions ? (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 md:justify-end">
          {views}
          {actions ? (
            <div className="flex shrink-0 items-center gap-2">{actions}</div>
          ) : null}
        </div>
      ) : null}
    </header>
  );
}

/**
 * A page's title where the page has no header of its own, in the bar's
 * context (Todo's week): the page's one `h1` and its meta after it, on the
 * bar's one line. A phone's bar has no room beside the title, so there the
 * meta goes under it.
 */
export function BarTitle({
  title,
  status,
  className,
}: {
  title: ReactNode;
  status?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col justify-center md:flex-row md:items-baseline md:justify-start md:gap-2",
        className,
      )}
    >
      <h1 className="emph-label truncate text-sm max-md:leading-tight md:shrink-0">
        {title}
      </h1>
      {status ? (
        <div className="emph-meta flex min-w-0 items-center gap-1 truncate md:flex-1">
          {status}
        </div>
      ) : null}
    </div>
  );
}
