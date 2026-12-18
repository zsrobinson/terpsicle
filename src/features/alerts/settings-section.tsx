import { InlineError } from "~/ui/inline-error";
import { PageSection } from "~/ui/page-section";
import { RowSkeleton } from "~/ui/skeleton";
import { useSeatWatches, useSeatWatchesSync } from "./seat-watches";
import { WatchingList } from "./watching-list";

// Settings › Seat alerts → "Watching for a seat" (`/settings/seat-alerts`,
// from the account menu and the alert emails): every section you watch,
// with Stop. Shown only when signed in.

export function SeatWatchesSection() {
  useSeatWatchesSync();
  const list = useSeatWatches();
  const loaded = list.data !== undefined;
  return (
    <PageSection size="reading" title="Watching for a seat">
      {loaded ? (
        <WatchingList />
      ) : list.isError ? (
        <InlineError
          message="We couldn't load the sections you're watching. Check your connection and try again."
          onRetry={() => void list.refetch()}
        />
      ) : (
        <RowSkeleton
          rows={1}
          inset={false}
          label="Loading the sections you're watching"
        />
      )}
      {/* With nothing watched, the list's own line says how to start. */}
      {loaded && list.data.length > 0 ? (
        <p className="text-muted text-xs">
          We'll let you know when a seat opens. Watches end when the term does.
        </p>
      ) : null}
    </PageSection>
  );
}
