import {
  ListRow,
  PanelBody,
  PanelHeader,
  SectionHeader,
} from "~/components/panel";
import { Skeleton } from "~/ui/skeleton";

// Travel loading, in the shape of what loads (review r10: the generic
// skeleton's three bulleted rows at a 46px pitch sat ~64px above the
// connections, with no settings line or group label). Kept out of the
// panel's chunk so the sidebar can show it while that chunk loads; the
// panel shows its connections' part while the routes load.

const LINE_WIDTHS = [0.55, 0.62, 0.5];

/** The whole Travel tab loading: its header, settings line and connections. */
export function TravelSkeleton() {
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="panel-skeleton">
      <PanelHeader title="Travel" />
      <PanelBody className="pb-6">
        <div
          aria-hidden="true"
          className="px-2"
          data-travel-skeleton="settings"
        >
          {/* The settings row: a row's 8px of padding round a 16px line. */}
          <div className="flex h-8 items-center gap-2 px-2">
            <Skeleton className="h-3 w-3/5" />
            <Skeleton className="ml-auto h-3 w-14" />
          </div>
        </div>
        <ConnectionsSkeleton />
      </PanelBody>
    </div>
  );
}

/**
 * The connections loading: a group's label over rows of a connection's
 * shape (a 20px line of codes and status, a 16px line of facts: 56px apart).
 */
export function ConnectionsSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <section role="status" aria-label="Working out travel times">
      <div aria-hidden="true">
        <SectionHeader title={<Skeleton className="h-2.5 w-20" />} />
        {Array.from({ length: rows }, (_, i) => (
          <ListRow
            // Rows never reorder.
            // biome-ignore lint/suspicious/noArrayIndexKey: see above
            key={i}
            data-travel-skeleton="row"
          >
            <div className="flex h-5 items-center gap-3">
              <Skeleton
                className="h-3"
                style={{ width: `${(LINE_WIDTHS[i % 3] ?? 0.55) * 100}%` }}
              />
              <Skeleton className="ml-auto h-3 w-16 shrink-0" />
            </div>
            <div className="flex h-4 items-center">
              <Skeleton className="h-2.5 w-3/4" />
            </div>
          </ListRow>
        ))}
      </div>
    </section>
  );
}
