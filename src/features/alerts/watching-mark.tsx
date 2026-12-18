import { Bell } from "lucide-react";
import type { SectionKey, TermId } from "~/core/schema";
import { WithTooltip } from "~/ui/tooltip";
import { useSeatWatch } from "./seat-watches";

/** A filled bell after a section's seats while its seat watch is on. */
export function WatchingMark({
  termId,
  sectionKey: key,
}: {
  termId: TermId;
  sectionKey: SectionKey;
}) {
  const watch = useSeatWatch(termId, key);
  if (watch.kind !== "watching") return null;
  return (
    <WithTooltip label="Watching for a seat">
      <span
        className="relative z-10 shrink-0 text-muted"
        data-testid={`watching-${key}`}
      >
        <Bell className="size-3" fill="currentColor" aria-hidden />
        <span className="sr-only">Watching</span>
      </span>
    </WithTooltip>
  );
}
