import { cn } from "cn";
import { type ComponentProps, Fragment, type ReactNode } from "react";
import { useIsMobile } from "~/hooks/use-media-query";
import { toastsAboveFooter } from "~/lib/toasts-above-footer";
import { SECTION_BAND } from "~/ui/list-row";
import { PANEL_HEADER_ROW, PageHeader } from "~/ui/page-header";
import { RowSkeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";

// The row and the group bar are the kit's (src/components/ui/list-row.tsx),
// shared by every product; panels import them from here or from ~/ui.
export { GroupHeader, ListRow } from "~/ui/list-row";

// The anatomy every sidebar panel shares (docs/UX-REVIEW.md §2.3):
//
//   PanelHeader (48px, or the Back bar in a drill-in), outside the scroll
//   PanelBody: the one scroll area
//     SectionHeader: the one section label, sticky at top-0,
//       "Sections  3 of 14 fit  …"
//       GroupHeader nested (~/ui): sticky under it, collapsible
//       ("▾ Grace Kowalczyk …")
//         ListRow (~/ui) …
//     SectionHeader: every section, forms too ("Filters"), the same label
//   PanelFooter (optional): sticky at the bottom, the panel's primary action
//
// On a phone the lit tool in the drawer's strip is the title, so a tool's own
// header isn't drawn (`tool`), and what it carried besides is the body's
// first line (`PanelFacts`).
//
// Space and the label carry the hierarchy: 24px between sections, no rules
// and no tinted bands. At most two sticky levels inside a PanelBody: a
// section, then a group.

/**
 * The 48px header at the top of a tab panel, one line: a title, its facts or
 * its status after it, and actions. The page kit's `PageHeader` at panel size.
 */
export function PanelHeader({
  title,
  facts,
  keep,
  status,
  right,
  lead,
  tool = false,
}: {
  title: ReactNode;
  /**
   * The header is the tool's own name over it: on a phone, where the strip
   * right above says it, it's for a screen reader alone. Its facts and
   * actions go in the body there, as `PanelFacts`.
   */
  tool?: boolean;
  /**
   * Counts after the title ("16 credits", "5 courses"), joined by " · ".
   * The first is never cut: a later one goes out of sight first, whole, then
   * the title shortens.
   */
  facts?: readonly ReactNode[];
  /** How many facts are never cut, where it's more than the first. */
  keep?: number;
  /** Words after the title, in place of facts: which schedule, how far along. */
  status?: ReactNode;
  right?: ReactNode;
  /** A `BackButton` before the title, for a view that steps back in the panel. */
  lead?: ReactNode;
}) {
  const phone = useIsMobile();
  if (tool && phone) return <h2 className="sr-only">{title}</h2>;
  return (
    <PageHeader
      size="panel"
      title={title}
      status={status}
      facts={facts}
      keep={keep}
      actions={right}
      lead={lead}
    />
  );
}

/**
 * On a phone, the first line of a tool's body: the counts its header has on a
 * desktop, and its ⋯ at the end. It scrolls away with what it counts.
 */
export function PanelFacts({
  facts,
  right,
}: {
  facts: readonly ReactNode[];
  right?: ReactNode;
}) {
  const phone = useIsMobile();
  if (!phone) return null;
  return (
    <div
      data-panel-facts=""
      className="tnum flex min-h-9 items-center gap-2 px-4 text-muted text-xs"
    >
      {/* Not a paragraph: a count on its way is a skeleton's block. */}
      <div className="min-w-0 flex-1 truncate">
        {facts.map((fact, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a fact's place is what it is
          <Fragment key={i}>
            {i > 0 ? <MetaSep /> : null}
            {fact}
          </Fragment>
        ))}
      </div>
      {right}
    </div>
  );
}

/**
 * Search's header, in Schedule and in Plan: the field is the header, in the
 * band every tool's title sits in, so the rule under it stays put as you
 * switch tools. The title is there for screen readers; on screen the tab and
 * the field have said it.
 */
export function PanelSearchHeader({
  title,
  titleId,
  children,
}: {
  title: string;
  titleId?: string;
  /** The kit's `CourseSearchField`, `size="band"`. */
  children: ReactNode;
}) {
  return (
    <div
      data-panel-header="search"
      className={cn("flex items-center px-4", PANEL_HEADER_ROW)}
    >
      <h2 id={titleId} className="sr-only">
        {title}
      </h2>
      {children}
    </div>
  );
}

/** At most two sticky levels inside a PanelBody: a bar, then a group header. */
const STICKY_LEVELS = 2;

/** The scrolling part of a panel, under its header. */
export function PanelBody({
  focusable = false,
  labelledBy,
  className,
  children,
  ...handlers
}: {
  /**
   * A stop for Tab, so the keyboard can scroll it: for a panel that may
   * have nothing focusable in it (GenEd with every category covered).
   */
  focusable?: boolean;
  /** The panel title's id: a focusable body says what it is when focused. */
  labelledBy?: string;
  className?: string;
  children: ReactNode;
} & Pick<
  ComponentProps<"div">,
  "onPointerDown" | "onPointerUp" | "onPointerCancel"
>) {
  return (
    <div
      {...handlers}
      // The phone drawer measures this to pick a height that shows it.
      data-panel-body=""
      tabIndex={focusable ? 0 : undefined}
      {...(labelledBy
        ? { role: "group", "aria-labelledby": labelledBy }
        : undefined)}
      className={cn(
        "scroll-thin min-h-0 flex-1 overflow-y-auto overscroll-y-contain",
        // No reserved scrollbar gutter: it cost every row 11px with classic
        // scrollbars (rows wrapped, rules stopped short of the header's). A
        // panel that comes to scroll (Generate's "More filters") narrows once
        // instead (the owner, review round 5).
        // Inside its own edge, where nothing clips it.
        focusable && "focus-visible:-outline-offset-2",
        className,
      )}
      // A row focused while scrolling stops clear of the sticky Sections bar
      // and group header above it (two bands), never under them
      // (WCAG 2.4.11).
      style={{
        scrollPaddingTop: `calc(${STICKY_LEVELS} * var(--band-height) + 4px)`,
        scrollPaddingBottom: 4,
      }}
    >
      {children}
    </div>
  );
}

/**
 * The one section label (docs/RULES.md §4): its title, a muted count and
 * anything at its right, with an optional line under it saying what the
 * section does. 24px from the section above it (styles.css,
 * `data-section-header`). `sticky` pins it to the top of the PanelBody.
 * Where the three don't fit, the count gives way first, then the title, and
 * the action never does; what's cut has its words in a tooltip.
 */
export function SectionHeader({
  title,
  count,
  right,
  description,
  sticky = false,
  level = 3,
  className,
}: {
  title: ReactNode;
  /** One short line under the label: what the section does. */
  description?: ReactNode;
  /** "3 of 14 fit", "12": muted and tabular. */
  count?: string | number;
  /** Filters, jump links, a freshness note. */
  right?: ReactNode;
  sticky?: boolean;
  /**
   * 3 under a panel's own h2 (the scheduler's sidebar); 2 where the panel's
   * sections sit with no heading above them (Todo's panels).
   */
  level?: 2 | 3;
  className?: string;
}) {
  const Heading = level === 2 ? "h2" : "h3";
  const heading = (
    <Heading className="max-w-full shrink-0 truncate font-medium text-muted text-xs">
      {title}
    </Heading>
  );
  const bar = (
    <div
      data-section-header={description === undefined ? "" : undefined}
      className={cn(
        SECTION_BAND,
        "whitespace-nowrap",
        description === undefined && sticky && "sticky top-0 z-20",
        description === undefined && className,
      )}
    >
      {/* The title and its count share what the action leaves, as a panel
          header's do: the title first, the count in the rest. */}
      <div className="flex min-w-0 flex-1 items-baseline gap-2">
        {typeof title === "string" ? (
          <WithTooltip wordless label={title}>
            {heading}
          </WithTooltip>
        ) : (
          heading
        )}
        {count !== undefined ? (
          <WithTooltip wordless label={String(count)}>
            <span className="emph-meta min-w-0 truncate">{count}</span>
          </WithTooltip>
        ) : null}
      </div>
      {right ? (
        <div className="flex shrink-0 items-center gap-3">{right}</div>
      ) : null}
    </div>
  );
  if (description === undefined) return bar;
  return (
    <div
      data-section-header=""
      className={cn("bg-bg pb-2", sticky && "sticky top-0 z-20", className)}
    >
      {bar}
      <p className="-mt-1.5 px-4 text-muted text-xs">{description}</p>
    </div>
  );
}

/**
 * A small section label ("Bookmarked"): the same band as `SectionHeader`.
 * Kept so panels migrate on their own schedule.
 */
export function PanelLabel({
  children,
  right,
}: {
  children: ReactNode;
  right?: ReactNode;
}) {
  return <SectionHeader title={children} right={right} />;
}

/**
 * What a list or panel says when it's empty or can't load: a line or two, and
 * maybe one action. No illustrations. A product's first visit is the kit's
 * `EmptyState` (src/components/ui/empty-state.tsx) instead.
 */
export function PanelNote({
  children,
  action,
  className,
}: {
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("emph-secondary px-4 py-3 text-sm", className)}>
      <div>{children}</div>
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

/**
 * The bottom of a panel, pinned while its body scrolls: the one place for
 * the panel's primary action ("Generate plans", "Add as Plan C"). Put it
 * after the PanelBody, not inside it.
 */
export function PanelFooter({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      ref={toastsAboveFooter}
      className={cn(
        "flex shrink-0 items-center gap-2 border-hairline border-t bg-bg px-4 py-2",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** " · " between facts on one line, in a tertiary color. */
export function MetaSep() {
  // The spaces stay outside the hidden dot, so a screen reader still hears
  // two words ("FC01 Helena"), not one ("FC01Helena").
  return (
    <>
      {" "}
      <span aria-hidden="true" className="text-faint">
        ·
      </span>{" "}
    </>
  );
}

/**
 * What a tab shows until its feature registers a panel: its title over the
 * kit's row skeleton, with no copy about what's coming.
 */
export function PanelSkeleton({
  title,
  tool = false,
}: {
  title: string;
  /** A tool's panel, not a drill-in's (`PanelHeader`). */
  tool?: boolean;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="panel-skeleton">
      <PanelHeader title={title} tool={tool} />
      <RowSkeleton label={`Loading ${title}`} />
    </div>
  );
}
