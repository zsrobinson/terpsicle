import { cn } from "cn";
import { ListRow, PanelBody, PanelHeader } from "~/components/panel";
import { RADIUS } from "~/ui/radius";
import { Skeleton } from "~/ui/skeleton";

// The Courses tab loading, in the shape of what loads (review r11: the
// generic skeleton's rows sat at y96, 46px apart, for ~200ms before the
// courses landed at y124, 108px apart). Kept out of the panel's chunk so
// the sidebar can show it while that chunk loads; the panel shows it too
// while the schedule is read.

const LINE_WIDTHS = [0.42, 0.5, 0.38];

/** A bar on a text line: the line's own height, the bar centered in it. */
function Line({ height, bar }: { height: string; bar: string }) {
  return (
    <span className={`flex items-center ${height}`}>
      <Skeleton className={bar} />
    </span>
  );
}

/**
 * The Courses tab loading: its header (the tab's name, where the
 * schedule's goes, over its counts' line), the seats' freshness line, and rows of a placed course's shape:
 * a 20px code line, the title, the section's line, the seats and the
 * problems line, 16px each (104px, and the rows' 4px gap).
 */
export function CoursesSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="panel-skeleton">
      <PanelHeader
        // The tab's name until the schedule's own is read: one line, as
        // the name that replaces it.
        title="Courses"
        sub={
          <span className="inline-flex h-[1lh] items-center align-top">
            <Skeleton className="h-2.5 w-28" />
          </span>
        }
      />
      <PanelBody>
        <div
          role="status"
          aria-label="Loading your courses"
          data-courses-skeleton="list"
        >
          <div aria-hidden="true">
            {/* The seats' freshness line (`SeatsFreshnessRow`): 28px. */}
            <div className="flex min-h-7 items-center justify-end px-4 py-1">
              <Skeleton className="h-2.5 w-24" />
            </div>
            {Array.from({ length: rows }, (_, i) => (
              <ListRow
                // Rows never reorder.
                // biome-ignore lint/suspicious/noArrayIndexKey: see above
                key={i}
                align="start"
                data-courses-skeleton="row"
                lead={
                  <span className="flex h-5 items-center">
                    <Skeleton className={cn("size-2", RADIUS.dot)} />
                  </span>
                }
              >
                <Line height="h-5" bar="h-3 w-24" />
                <Line
                  height="h-4"
                  bar={`h-2.5 ${["w-1/2", "w-3/5", "w-2/5"][i % 3]}`}
                />
                <Line height="h-4" bar="h-2.5 w-2/5" />
                <span
                  className="mt-1 flex h-4 items-center"
                  style={{ width: `${(LINE_WIDTHS[i % 3] ?? 0.4) * 100}%` }}
                >
                  <Skeleton className="h-2.5 w-full" />
                </span>
                <Line height="h-4" bar="h-2.5 w-1/4" />
              </ListRow>
            ))}
          </div>
        </div>
      </PanelBody>
    </div>
  );
}
