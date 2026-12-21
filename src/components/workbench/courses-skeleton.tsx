import { cn } from "cn";
import {
  ListRow,
  PanelBody,
  PanelFacts,
  PanelHeader,
} from "~/components/panel";
import { RADIUS } from "~/ui/radius";
import { Skeleton } from "~/ui/skeleton";

// The Courses tab loading, in the shape of what loads. Kept out of the
// panel's chunk so the sidebar can show it while that chunk loads; the panel
// shows it too while the schedule is read.

/** A bar on a text line: the line's own height, the bar centered in it. */
function Line({ height, bar }: { height: string; bar: string }) {
  return (
    <span className={cn("flex items-center", height)}>
      <Skeleton className={bar} />
    </span>
  );
}

/** Rows of a placed course's shape: its name, its section, its seats. */
export function CourseRowsSkeleton({ rows }: { rows: number }) {
  return (
    <div
      role="status"
      aria-label="Loading your courses"
      data-courses-skeleton="list"
    >
      <div aria-hidden="true">
        {Array.from({ length: rows }, (_, i) => (
          <ListRow
            // biome-ignore lint/suspicious/noArrayIndexKey: rows never reorder
            key={i}
            align="start"
            data-courses-skeleton="row"
            lead={
              <span className="flex h-5 w-4 items-center justify-center">
                <Skeleton className={cn("size-2", RADIUS.dot)} />
              </span>
            }
          >
            <Line
              height="h-5"
              bar={cn("h-3", ["w-3/5", "w-4/5", "w-1/2"][i % 3])}
            />
            <Line height="mt-0.5 h-4" bar="h-2.5 w-3/4" />
            <Line height="mt-0.5 h-4" bar="h-2.5 w-1/2" />
          </ListRow>
        ))}
      </div>
    </div>
  );
}

/** The whole tab: its header, the tab's name where the schedule's goes. */
export function CoursesSkeleton({ rows = 3 }: { rows?: number }) {
  const counts = [
    <Skeleton key="counts" className="my-0.5 inline-block h-2.5 w-28" />,
  ];
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="panel-skeleton">
      <PanelHeader tool title="Courses" facts={counts} />
      <PanelBody className="pt-2 pb-6 max-md:pt-1">
        <PanelFacts facts={counts} />
        <CourseRowsSkeleton rows={rows} />
      </PanelBody>
    </div>
  );
}
