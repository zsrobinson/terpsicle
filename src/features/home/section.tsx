import { Link, type LinkProps } from "@tanstack/react-router";
import { cn } from "cn";
import { type ReactNode, useId } from "react";
import { IntegrationLabel } from "~/components/brand/integration-label";
import { CourseCode } from "~/components/course-code";
import type { CourseCode as Code, CourseColor, TermId } from "~/core/schema";
import { dotStyle } from "~/features/calendar/tint";
import { track } from "~/lib/analytics";
import { viewWords } from "~/lib/cross-link";
import type { ProductId } from "~/lib/products";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { InlineError } from "~/ui/inline-error";
import { RowList } from "~/ui/list-row";
import { OUTSIDE_TAB, OutsideArrow } from "~/ui/outside-link";
import { PageSection, SECTION_LINK } from "~/ui/page-section";
import { RADIUS } from "~/ui/radius";
import { RowSkeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";

// One part of Home (docs/PRODUCT-MODEL.md §3, "/home"): the reading
// pages' section (`PageSection` at `reading`, the heading Reviews' sections
// have), never a box or a rule, with the product's one "View …" link at the
// right as the quiet thing (`SECTION_LINK`), or, for a product that lives on
// another site for now, a way out there. Space alone sets the parts apart
// (RULES §8).
//
// Its rows are at the reading size, as on every page of words (`RowSize`): 16px
// for a row's main line, 14px for its facts. Every row and every one-line
// note is one height (`HOME_ROW`), and a part that loads reserves its rows
// at that height (`HomeSkeleton`, from the last visit's count), so when it
// fills in it fills its own rows and moves nothing under it.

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
  link = true,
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
  /**
   * False where the part's own row already opens the product (the next
   * term's plan): "View schedule" twice on one page says it twice.
   */
  link?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const action = !link ? undefined : outside ? (
    <WithTooltip label={tooltip}>
      <a href={outside.href} {...OUTSIDE_TAB} className={SECTION_LINK}>
        {outside.label}
        <OutsideArrow />
      </a>
    </WithTooltip>
  ) : (
    <WithTooltip label={tooltip}>
      <Link
        to={to}
        search={search}
        params={params}
        onClick={() => homeLinkClicked(product)}
        className={SECTION_LINK}
      >
        {viewWords(product)}
      </Link>
    </WithTooltip>
  );
  return (
    <PageSection
      size="reading"
      aria-labelledby={id}
      // Each part shows a piece of its product, so it wears its mark: and
      // with the mark on the title, the "View …" link beside it needn't.
      mark={<IntegrationLabel product={product} iconOnly />}
      title={
        <span id={id}>
          {title}
          {tag}
          {meta ? <span className="emph-meta ml-2">{meta}</span> : null}
        </span>
      }
      aside={action}
    >
      {/* One block under the heading: the kit's gap above it, none
          between a part's rows and its notes. */}
      <div className="flex flex-col">{children}</div>
    </PageSection>
  );
}

/** Which of Home's links into a product get followed: the product only. */
export function homeLinkClicked(to: ProductId): void {
  track("home_link_clicked", { to });
}

/**
 * Every row on Home and every note standing in for rows: one height, so a
 * part is as tall as its row count. Its list (`HomeList`, or a `RowList`
 * at the column's `edge`) keeps its words on the column's edge.
 */
export const HOME_ROW = "min-h-15";

/**
 * A row that answers as a whole (its link's `ROW_LINK` covers it): the
 * rows a Home list's gliding fill goes to (docs/RULES.md §8).
 */
export const HOME_ROW_TARGET = { "data-row-target": "" } as const;

/** What a Home list's fill goes to: its whole-row targets, nothing else. */
const HOME_GLIDE_ITEMS = "[data-glide-item][data-row-target]";

/**
 * A list of Home's rows, on the column's edge, a hairline between each two
 * (its rows run to two lines), under one gliding fill (RULES §8; review r8:
 * Home's lists had none): the fill slides from row to row, and over a row
 * that isn't one target (a walk between classes) it waits.
 */
export function HomeList({
  label,
  divided = true,
  children,
}: {
  label: string;
  /** False for Today's classes, whose walks join two rows a hairline would part. */
  divided?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={GLIDE_GROUP}>
      <GlideFill items={HOME_GLIDE_ITEMS} />
      {/* The group's own fill, which skips what isn't a target, not the list's. */}
      <RowList
        as="ul"
        aria-label={label}
        edge="column"
        divided={divided}
        glide={false}
      >
        {children}
      </RowList>
    </div>
  );
}

/**
 * A row's room, for reserving rows that haven't come yet: its 60px (a
 * 24px main line and a 20px one, 8px over and under) and the 4px under it
 * (the kit's list row, `mb-1`). At 56px, three rows' list came 12px taller
 * than its skeleton and moved Unread chat under it (review round 17).
 */
export const ROW_REM = 4;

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
        className="min-h-15 flex-row items-center justify-between gap-3 py-2 [&>p]:min-w-0 [&>p]:text-pretty"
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
        "emph-secondary flex min-h-15 items-center text-pretty text-base",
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
export function CourseDot({
  color,
  className,
}: {
  color: CourseColor | null;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "block size-2 shrink-0",
        RADIUS.dot,
        !color && "bg-fg",
        className,
      )}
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
  /** Null while the catalog loads, or where it has none; left out where the row never shows one. */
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
        // From a tablet up, one line: the title cut short. A phone has no
        // room beside the code, so there the title takes the line under it,
        // its whole width. It comes with the catalog, after the row is
        // drawn, so that line is held from the start and nothing under the
        // row moves when it fills.
        className={cn(
          stretch && ROW_LINK,
          "min-w-0 max-md:block md:flex md:items-center md:gap-2",
        )}
      >
        <CourseDot
          color={color}
          className="max-md:mr-2 max-md:inline-block max-md:align-middle"
        />
        <span
          className={cn(
            "ident font-semibold md:shrink-0",
            muted ? "text-muted" : "text-fg",
          )}
        >
          {code}
        </span>
        {title !== undefined ? (
          <span
            className={cn(
              "truncate max-md:block max-md:min-h-6 md:min-w-0",
              muted ? "text-muted" : "text-fg",
            )}
          >
            {title}
          </span>
        ) : null}
      </CourseCode>
    </WithTooltip>
  );
}
