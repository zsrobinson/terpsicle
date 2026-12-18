import { cn } from "cn";
import { CalendarDays } from "lucide-react";
import { useMemo } from "react";
import {
  PanelBody,
  PanelFooter,
  PanelHeader,
  PanelSkeleton,
  SectionHeader,
} from "~/components/panel";
import type { TermId } from "~/core/schema";
import { WatchingList } from "~/features/alerts/watching-list";
import { SeatsFreshnessRow } from "~/features/course-details/seats-freshness";
import { DraftLine, PlanHeading } from "~/features/courses/main-plan-line";

import { useCatalog } from "~/state/catalog-store";
import { useAcademicCalendar } from "~/state/data-hooks";
import {
  useActiveTerm,
  useCoursesKnown,
  useCurrentPlan,
  useFitContext,
  usePlacedSections,
  useTermCatalog,
} from "~/state/hooks";
import { useSeatWatchList } from "~/state/query/seat-watches";
import { Button } from "~/ui/button";
import { EmptyState } from "~/ui/empty-state";
import { InlineError } from "~/ui/inline-error";
import { ListRow, RowList } from "~/ui/list-row";
import { OutsideLink } from "~/ui/outside-link";
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";
import { copySectionCodes, downloadIcs, TESTUDO_DROP_ADD } from "./actions";
import { RegistrationChecklist } from "./registration-checklist";

// The Register tab (SPEC §3.10): registration day's checklist. What to
// register for, in order, with Testudo's codes, a Registered mark and a seat
// watch per section; then, once you're in, the .ics file. Sharing is the
// Share button over the calendar.

export function RegisterPanel() {
  const current = useCurrentPlan();
  const { term } = useActiveTerm();
  const catalog = useTermCatalog(current?.termId ?? null);
  const sections = usePlacedSections();
  const fit = useFitContext();
  // Cached and offline-safe; no file for the term reads as "not published".
  const calendar = useAcademicCalendar(current?.termId ?? null);
  // A newer format than this tab reads: only Reload helps.
  const stale = useCatalog((s) => s.appStale);
  const registeredKeys = current?.plan.registered;
  const registered = useMemo(
    () => new Set(registeredKeys ?? []),
    [registeredKeys],
  );

  // Placed courses whose sections the catalog hasn't brought yet: drawn
  // before them, the list was empty, then 500px of rows arrived above
  // "Copy all…" and the rest. Until the catalog can say,
  // the panel is its skeleton, so the list comes in at its height.
  const placed = useMemo(
    () =>
      (current?.plan.courses ?? [])
        .filter((c) => c.sectionCode !== null)
        .map((c) => c.courseCode),
    [current?.plan.courses],
  );
  const known = useCoursesKnown(current?.termId ?? null, placed);
  if (!current || !known) return <PanelSkeleton title="Register" />;
  const { plan, termId, readOnly } = current;
  const termName = term?.name ?? "This term";
  const empty = sections.length === 0;
  const done = sections.filter((s) => registered.has(s.key)).length;
  const calendarReady = calendar.state === "ready";
  const notPublished =
    calendarReady &&
    (calendar.calendar === null || calendar.calendar.status !== "published");

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelHeader title="Register" sub={<PlanHeading current={current} />} />
      <PanelBody className={cn("pb-4", empty && "flex flex-col")}>
        <DraftLine current={current} />
        {empty ? (
          <EmptyState
            headingLevel={3}
            className="px-4 py-8"
            title="Nothing to register for yet"
            line="Add a course to see what to register for, and in what order."
          />
        ) : (
          <>
            <SectionHeader
              title="What to register for"
              count={
                readOnly
                  ? sections.length
                  : `${done} of ${sections.length} registered`
              }
              right={
                <WithTooltip label="Copy every code, one course to a line, like CMSC351 0101">
                  <Button
                    variant="ghost"
                    size="xs"
                    className="-mr-2 whitespace-nowrap px-2 text-muted"
                    onClick={() => void copySectionCodes(plan)}
                  >
                    Copy all
                  </Button>
                </WithTooltip>
              }
            />
            <p className="px-4 pb-2 text-pretty text-muted text-xs">
              The sections most likely to fill go first. Backups also fit your
              schedule.
            </p>
            <RegistrationChecklist
              planId={plan.id}
              termId={termId}
              sections={sections}
              registered={registered}
              seats={catalog?.seats?.seats ?? null}
              fit={fit}
              readOnly={readOnly}
            />
            <SeatsFreshnessRow termId={termId} />
          </>
        )}

        <Watching termId={termId} />

        {empty ? null : (
          <>
            <SectionHeader title="After you register" />
            <CalendarRow
              hint={
                notPublished
                  ? `${termName}'s dates aren't published yet. Check back once the provost posts the academic calendar.`
                  : calendar.state === "error"
                    ? "The term's dates didn't load"
                    : "Weekly classes from the first day, with breaks and holidays skipped"
              }
              disabled={!calendarReady || notPublished}
              onClick={() => {
                if (!calendarReady) return;
                downloadIcs({
                  termId,
                  termName,
                  sections,
                  calendar: calendar.calendar,
                });
              }}
            />
          </>
        )}
        {calendar.state === "error" && !empty ? (
          <InlineError
            className="px-4"
            message={
              stale
                ? "Terpsicle has been updated since this page opened. Reload to get the term's dates."
                : "Couldn't load the term's dates, so there's no calendar file yet. Check your connection and try again."
            }
            onRetry={calendar.retry}
            reload={stale}
            retryTooltip={stale ? undefined : "Load the term's dates again"}
          />
        ) : null}
      </PanelBody>
      {empty || readOnly ? null : (
        <PanelFooter>
          <WithTooltip label="Testudo's Drop/Add, where you enter these codes">
            <Button
              className="flex-1"
              render={<OutsideLink href={TESTUDO_DROP_ADD} />}
            >
              Register on Testudo
            </Button>
          </WithTooltip>
        </PanelFooter>
      )}
    </div>
  );
}

/** The sections you're watching for a seat, when there are any. */
function Watching({ termId }: { termId: TermId }) {
  const count = useSeatWatchList()?.length ?? 0;
  if (count === 0) return null;
  return (
    <section aria-label="Watching for a seat">
      <SectionHeader title="Watching for a seat" count={count} />
      <WatchingList termId={termId} className="px-4" />
    </section>
  );
}

/** The .ics file, for once you're in: one row, pressed anywhere. */
function CalendarRow({
  hint,
  disabled,
  onClick,
}: {
  hint: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <RowList>
      <ListRow
        align="start"
        lead={
          <span className="flex h-5 items-center text-muted">
            <CalendarDays size={16} aria-hidden="true" />
          </span>
        }
        secondary={<span className="block text-pretty">{hint}</span>}
      >
        <WithTooltip label="Download a file for Google Calendar, Apple Calendar or Outlook">
          <button
            type="button"
            onClick={disabled ? undefined : onClick}
            // aria-disabled, not disabled: the hint still explains why.
            aria-disabled={disabled}
            className={cn(
              "text-left font-medium text-sm outline-hidden after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-3 focus-visible:after:ring-ring/30",
              RADIUS.rowAfter,
              disabled && "text-muted",
            )}
          >
            Add to your calendar (.ics)
          </button>
        </WithTooltip>
      </ListRow>
    </RowList>
  );
}
