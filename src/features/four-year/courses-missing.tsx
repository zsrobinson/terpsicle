import { InlineError } from "~/ui/inline-error";
import { useIndexStale } from "./data";
import { useModel } from "./model";

/**
 * Some of the plan's courses didn't load (offline, a file gone), in place of
 * what would be worked out from them: a total or a list of problems without
 * them reads as the whole. Try again asks for what failed.
 */
export function CoursesMissing({
  message,
  className,
}: {
  /** What can't be said without them. */
  message: string;
  className?: string;
}) {
  const { retryCourses } = useModel();
  const stale = useIndexStale();
  return (
    <InlineError
      message={
        stale
          ? "Terpsicle has been updated since this page opened. Reload to load your courses."
          : message
      }
      reload={stale}
      onRetry={retryCourses}
      retryTooltip="Load the rest of your courses"
      className={className}
    />
  );
}
