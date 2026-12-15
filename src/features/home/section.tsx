import { Link, type LinkProps } from "@tanstack/react-router";
import { cn } from "cn";
import { ArrowRight } from "lucide-react";
import type { ReactNode } from "react";
import { IntegrationLabel } from "~/components/brand/integration-label";
import { CourseCode } from "~/components/course-code";
import type { CourseCode as Code, CourseColor, TermId } from "~/core/schema";
import { dotStyle } from "~/features/calendar/tint";
import { track } from "~/lib/analytics";
import { viewWords } from "~/lib/cross-link";
import type { ProductId } from "~/lib/products";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { InlineError } from "~/ui/inline-error";
import { OUTSIDE_TAB, OutsideArrow } from "~/ui/outside-link";
import { PageSection } from "~/ui/page-section";
import { RADIUS } from "~/ui/radius";
import { RowSkeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";

// One part of Home (docs/PRODUCT-MODEL.md §3, "/home"): the kit's
// `PageSection`, never a box, under the product's mark and a plain title,
// with the product's one "View …" link at the right (rubric 5), or, for a
// product that lives on another site for now, a way out there.
//
// Every row and every one-line note is one height (`HOME_ROW`), and a part
// that loads reserves its rows at that height (`HomeSkeleton`, from the
// last visit's count), so when it fills in it fills its own rows and moves
// nothing under it.

export function HomeSection({
  product,
  title,
  to,
  search,
  params,
  tooltip,
  tag,
  meta,
  outside,
  children,
}: {
  product: ProductId;
  title: string;
  /** After the title: the term's tag, as everywhere a term is named. */
  tag?: ReactNode;
  /** Muted words after the title: "as of 2:10 PM". */
  meta?: ReactNode;
  /** Where "View …" goes. */
  to: LinkProps["to"];
  search?: LinkProps["search"];
  params?: LinkProps["params"];
  /** The link's tooltip, when its words alone don't say where it goes. */
  tooltip: string;
  /** Another site in place of the product's page: its address and words. */
  outside?: { href: string; label: string };
  children: ReactNode;
}) {
  const linkClass =
    // inline-block: its baseline is its text's, so it sits on the title's
    // line while its padding makes a 44px target on phones.
    "inline-block whitespace-nowrap font-medium text-muted text-xs transition-colors hover:text-fg max-md:-my-3 max-md:py-3";
  return (
    <PageSection
      title={
        // Inline, not flex: the heading's baseline stays its words', so the
        // link beside it lines up with them rather than the mark's edge.
        <span>
          <IntegrationLabel product={product}>{title}</IntegrationLabel>
          {tag}
          {meta ? <span className="emph-meta ml-2">{meta}</span> : null}
        </span>
      }
      aside={
        <WithTooltip label={tooltip}>
          {outside ? (
            <a href={outside.href} {...OUTSIDE_TAB} className={linkClass}>
              {outside.label}
              <OutsideArrow className="ml-0.5 inline align-[-1px]" />
            </a>
          ) : (
            <Link
              to={to}
              search={search}
              params={params}
              onClick={() => homeLinkClicked(product)}
              className={linkClass}
            >
              {viewWords(product)}
              <ArrowRight
                size={13}
                aria-hidden="true"
                className="ml-1 inline align-[-2px]"
              />
            </Link>
          )}
        </WithTooltip>
      }
    >
      {children}
    </PageSection>
  );
}

/** Which of Home's links into a product get followed: the product only. */
export function homeLinkClicked(to: ProductId): void {
  track("home_link_clicked", { to });
}

/**
 * Every row on Home and every note standing in for rows: one height, so a
 * part is as tall as its row count. Its words keep the column's edge; its
 * hover fill reaches past it, as Rhea's inset rows do in a panel.
 */
export const HOME_ROW = "-mx-2 min-h-14";

/**
 * A row that answers as a whole (its link's `ROW_LINK` covers it): the
 * rows a Home list's gliding fill goes to (docs/RULES.md, C5, M1).
 */
export const HOME_ROW_TARGET = { "data-row-target": "" } as const;

/** What a Home list's fill goes to: its whole-row targets, nothing else. */
const HOME_GLIDE_ITEMS = "[data-glide-item][data-row-target]";

/**
 * A list of Home's rows under one gliding fill (RULES M1; review r8: Home's
 * lists had none): the fill slides from row to row, and over a row that
 * isn't one target (a walk between classes) it waits.
 */
export function HomeList({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className={GLIDE_GROUP}>
      <GlideFill items={HOME_GLIDE_ITEMS} />
      <ul aria-label={label}>{children}</ul>
    </div>
  );
}

/**
 * A row's room, for reserving rows that haven't come yet: its 56px and the
 * 4px under it (the kit's list row, `mb-1`). At 56px, three rows' list came
 * 12px taller than its skeleton and moved Unread chat under it (review
 * round 17).
 */
export const ROW_REM = 3.75;

/** Rows loading, holding the height the rows will have. */
export function HomeSkeleton({ rows, label }: { rows: number; label: string }) {
  if (rows <= 0) return null;
  return (
    <div style={{ minHeight: `${rows * ROW_REM}rem` }}>
      <RowSkeleton rows={rows} inset={false} label={label} />
    </div>
  );
}

/**
 * A part that didn't load: its sentence and Try again on one row, in the
 * rows held for it, so the failure moves nothing under it either.
 */
export function HomeError({
  rows,
  message,
  onRetry,
}: {
  rows: number;
  message: string;
  onRetry: () => void;
}) {
  return (
    <div style={{ minHeight: `${Math.max(1, rows) * ROW_REM}rem` }}>
      <InlineError
        message={message}
        onRetry={onRetry}
        className="min-h-14 flex-row items-center justify-between gap-3 py-2 [&>p]:min-w-0 [&>p]:text-pretty"
      />
    </div>
  );
}

/** One quiet line where a part has nothing to list, a row's height. */
export function HomeNote({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <p
      className={cn(
        "emph-secondary flex min-h-14 items-center text-pretty text-xs",
        className,
      )}
    >
      {children}
    </p>
  );
}

/** A row's one link, answering for the whole row (which is `relative`). */
export const ROW_LINK = "after:absolute after:inset-0";

/** A course's color, as a dot: the same course, the same color, in every part. */
export function CourseDot({ color }: { color: CourseColor | null }) {
  return (
    <span
      aria-hidden="true"
      className={cn("block size-2 shrink-0", RADIUS.dot, !color && "bg-fg")}
      style={color ? dotStyle(color) : undefined}
    />
  );
}

/**
 * A course code on Home: a View link to Schedule's drill-in, in its term
 * (rule 2, `CourseCode`), never cut short. With `title`, the course's title
 * follows it inside the link and takes what room is left, cut short with
 * the whole of it in the tooltip; the link answers for the row.
 */
export function HomeCourseLink({
  code,
  termId,
  title,
  color,
  muted = false,
  stretch = true,
}: {
  code: Code;
  termId: TermId | null;
  title?: string | null;
  color: CourseColor | null;
  /** A class that's over today: quieter, never faded. */
  muted?: boolean;
  /** Answers for the whole row; false where the row has other controls. */
  stretch?: boolean;
}) {
  return (
    <WithTooltip
      label={`${title ? `${code}: ${title}` : code}. View it in Schedule`}
    >
      <CourseCode
        code={code}
        termId={termId}
        onClick={() => homeLinkClicked("schedule")}
        className={cn(stretch && ROW_LINK, "flex min-w-0 items-center gap-2")}
      >
        <CourseDot color={color} />
        <span
          className={cn(
            "ident shrink-0 font-semibold",
            muted ? "text-muted" : "text-fg",
          )}
        >
          {code}
        </span>
        {title ? (
          <span
            className={cn("min-w-0 truncate", muted ? "text-muted" : "text-fg")}
          >
            {title}
          </span>
        ) : null}
      </CourseCode>
    </WithTooltip>
  );
}
