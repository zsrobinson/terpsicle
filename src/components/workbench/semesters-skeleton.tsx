import { cn } from "cn";
import type { CSSProperties, ReactNode } from "react";
import { BOOT_ATTRS } from "~/lib/boot-hints";
import { DENSE_CARD_SURFACE } from "~/ui/card";
import { PANEL_HEADER_ROW } from "~/ui/page-header";
import { PAGE_WIDTH } from "~/ui/product-page";
import { RADIUS } from "~/ui/radius";
import { ROW_GAP } from "~/ui/row-gap";
import { Skeleton } from "~/ui/skeleton";
import { PendingSheet } from "./pending-sheet";

// Plan's semesters before they're read: the cards where they'll stand, at
// their own sizes, so nothing moves as they fill. The boxes below are the
// board's too (~/features/four-year/board), so the two can't come apart.
// It's here, not with Plan, because the Worker draws it in the page's first
// HTML, from the chunk every route's loading state shares.

/** A canvas's one column, its header's and its semesters'. */
export const PLAN_COLUMN = cn("mx-auto w-full px-4", PAGE_WIDTH.app);
/** Before UMD, then a group per school year. */
export const SEMESTER_GROUPS = "@container space-y-6";
/** A group's heading line. */
export const GROUP_HEADING = "mb-2 flex min-h-7 items-center gap-2";
/** A year's, whose Winter and Summer buttons are 36px on a phone. */
export const YEAR_HEADING = cn(GROUP_HEADING, "max-md:min-h-9");
/** A year's semesters, two to a line where there's room. */
export const YEAR_GRID = "grid grid-cols-1 gap-3 @lg:grid-cols-2";
/** A semester's card. */
export const TERM_CARD = cn("@container/card min-w-0 p-1", DENSE_CARD_SURFACE);
/** Its name and credits. */
export const TERM_HEADER =
  "flex h-10 min-w-0 items-center gap-2 px-2 max-md:h-11";
/** One of its rows: a course, or "Add a course". */
export const TERM_ROW = "flex h-8 items-center px-2 text-sm max-md:h-11";

/** A year as the skeleton draws it: each semester's courses, and its place. */
export interface SkeletonYear {
  key: string | number;
  terms: readonly {
    key: string;
    courses: number | SeenRows;
    /** What it shows of its grades (~/core/four-year/loading-shape). */
    grades?: number | string;
    className?: string;
  }[];
}

/** Rows counted in CSS: one to a line, and two to a line where they're so. */
interface SeenRows {
  "--rows": string;
  "--pairs"?: string;
}

/**
 * A plan nobody has read yet: four years, the counts this browser last saw
 * in it (`rememberFourYear`, ~/lib/boot-hints), or four courses a semester
 * and nothing before. Custom properties, so the Worker's HTML has them.
 */
const LAST_SEEN: readonly SkeletonYear[] = [0, 1, 2, 3].map((year) => ({
  key: year,
  terms: ["fall", "spring"].map((key, i) => ({
    key,
    courses: { "--rows": `var(${BOOT_ATTRS.semesterVar}${year * 2 + i}, 4)` },
    grades: `var(${BOOT_ATTRS.gradesVar}${year * 2 + i}, 0)`,
  })),
}));
const LAST_SEEN_BEFORE: SeenRows = {
  "--rows": `var(${BOOT_ATTRS.beforeVar}, 0)`,
  "--pairs": `var(${BOOT_ATTRS.beforePairsVar}, 0)`,
};

/**
 * As tall as `--rows` rows and their gaps, whatever's drawn in it. Enough
 * are drawn to fill most plans' lists; past them the card is only its height.
 */
const SEEN_HEIGHT =
  "h-[calc(var(--lines)*2.25rem)] overflow-hidden [--lines:var(--rows)] max-md:h-[calc(var(--lines)*3rem)]";
const SEEN_DRAWN = { one: 6, pairs: 12 };

/** How wide each row's words are, so they read as text. */
const WIDTHS = ["w-2/5", "w-1/2", "w-1/3", "w-3/5", "w-2/5"];

function Rows({
  courses,
  add,
  className,
}: {
  courses: number | SeenRows;
  /** "Add a course" under them; a shared plan has none. */
  add: boolean;
  className?: string;
}) {
  const seen = typeof courses === "number" ? null : courses;
  const drawn =
    typeof courses === "number"
      ? courses
      : courses["--pairs"]
        ? SEEN_DRAWN.pairs
        : SEEN_DRAWN.one;
  return (
    <>
      <div
        style={(seen as CSSProperties | null) ?? undefined}
        className={cn(
          className,
          seen && SEEN_HEIGHT,
          seen?.["--pairs"] && "@lg:[--lines:var(--pairs)]",
        )}
      >
        {Array.from({ length: drawn }, (_, i) => (
          <div
            // Rows never reorder.
            // biome-ignore lint/suspicious/noArrayIndexKey: see above
            key={i}
            className={cn(TERM_ROW, ROW_GAP, "gap-3")}
          >
            <Skeleton className="h-3 w-14 shrink-0" />
            <span className="min-w-0 flex-1">
              <Skeleton className={cn("h-3", WIDTHS[i % WIDTHS.length])} />
            </span>
            {/* The grade's column, where the semester has one, then the
                credits': a row's own widths. */}
            <span className="flex shrink-0 items-center">
              <span className="flex w-[calc(min(var(--grades,0),1)*2.25rem)] justify-center overflow-hidden max-md:w-[calc(min(var(--grades,0),1)*2.5rem)]">
                <Skeleton data-skeleton-grade="" className="h-3 w-3" />
              </span>
              <span className="flex w-7 justify-end">
                <Skeleton className="h-3 w-2" />
              </span>
            </span>
          </div>
        ))}
      </div>
      {add ? (
        <div className={TERM_ROW}>
          <Skeleton className="h-3 w-28" />
        </div>
      ) : null}
    </>
  );
}

/** The semesters, loading. Decorative: what holds it says it's loading. */
export function SemestersSkeleton({
  before = LAST_SEEN_BEFORE,
  years = LAST_SEEN,
  add = true,
}: {
  /** Before UMD's rows; null leaves the group out. */
  before?: number | SeenRows | null;
  years?: readonly SkeletonYear[];
  add?: boolean;
}) {
  return (
    <div
      aria-hidden="true"
      data-slot="semesters-skeleton"
      className={SEMESTER_GROUPS}
    >
      {before === null ? null : (
        <div>
          <div className={GROUP_HEADING}>
            <Skeleton className="h-3 w-64" />
          </div>
          {/* No container of its own: its columns are the group's width's. */}
          <div
            data-skeleton-card="before"
            className={cn("p-1", DENSE_CARD_SURFACE)}
          >
            <Rows courses={before} add={add} className={BEFORE_COLUMNS} />
          </div>
        </div>
      )}
      {years.map((year) => (
        <div key={year.key}>
          <div className={add ? YEAR_HEADING : GROUP_HEADING}>
            <Skeleton className="h-3 w-28" />
          </div>
          <div className={YEAR_GRID}>
            {year.terms.map((term) => (
              <div
                key={term.key}
                data-skeleton-card={term.key}
                className={cn(TERM_CARD, term.className)}
                style={{ "--grades": term.grades } as CSSProperties}
              >
                <div className={TERM_HEADER}>
                  <Skeleton className="h-4 w-20" />
                  {/* "14 credits", and "· 3.50 GPA" once it has one. */}
                  <Skeleton
                    className={cn(
                      "ml-auto h-3 w-[calc(4.5rem+max(var(--grades,0)-1,0)*4.5rem)]",
                      // Its ⋯ is always there under a finger.
                      add && "pointer-coarse:mr-8",
                    )}
                  />
                </div>
                <Rows courses={term.courses} add={add} />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Before UMD's rows, two to a line where there's room: it's as wide as a year. */
export const BEFORE_COLUMNS = "grid grid-cols-1 gap-x-6 @lg:grid-cols-2";

/**
 * Plan's page under the bar before its code or its plans are here. In a
 * browser that has a four-year plan (its last visit marked `<html>`,
 * ~/lib/boot-hints): past the rail, the sheet with its sidebar and the
 * semesters under the summary's line; on a phone, the summary and the
 * semesters. It ends at the window's foot, so the page never scrolls.
 * Without one, the empty sheet the start page comes to, and what a phone
 * holds in its place (`start`). Decorative: what holds it says it's loading.
 */
export function PlanPending({ start }: { start?: ReactNode }) {
  return (
    <div aria-hidden="true" className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col [:root[data-boot-four-year]_&]:hidden">
        <PendingSheet />
        {start}
      </div>
      <div className="hidden min-w-0 flex-1 [:root[data-boot-four-year]_&]:flex">
        {/* The rail's own width. */}
        <div className="w-14 shrink-0 max-md:hidden" />
        <div
          data-sheet="rail"
          className={cn(
            "relative flex-1 border-hairline bg-bg max-md:rounded-none md:mr-2 md:mb-2 md:border",
            RADIUS.container,
          )}
        >
          <div className="absolute inset-0 flex overflow-hidden">
            {/* Its line is the sidebar's last pixel, as WorkbenchSidebar's. */}
            <div className="w-sidebar shrink-0 border-hairline border-r max-md:hidden">
              <div className={cn("flex items-center px-4", PANEL_HEADER_ROW)}>
                <Skeleton className="h-4 w-20" />
              </div>
              <div className="flex flex-col gap-6 px-4 pt-6">
                {["w-1/3", "w-1/2", "w-2/5", "w-1/2", "w-1/3", "w-2/5"].map(
                  (width, i) => (
                    <Skeleton
                      // Lines never reorder.
                      // biome-ignore lint/suspicious/noArrayIndexKey: see above
                      key={i}
                      className={cn("h-3", width)}
                    />
                  ),
                )}
              </div>
            </div>
            <div className="min-w-0 flex-1">
              <div className={PANEL_HEADER_ROW}>
                <div className={cn(PLAN_COLUMN, "flex h-full items-center")}>
                  <Skeleton className="h-3 w-64" />
                </div>
              </div>
              <div className={cn(PLAN_COLUMN, "pt-4")}>
                <SemestersSkeleton />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
