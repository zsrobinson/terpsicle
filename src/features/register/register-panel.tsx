import { cn } from "cn";
import { CalendarDays, Copy } from "lucide-react";
import { type ReactNode, useMemo } from "react";
import {
  PanelBody,
  PanelHeader,
  PanelNote,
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
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { InlineError } from "~/ui/inline-error";
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";
import { copySectionCodes, downloadIcs } from "./actions";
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
  // "Copy all…" and the rest (review round 15). Until the catalog can say,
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
      <PanelBody className="pb-4">
        <DraftLine current={current} />
        {empty ? (
          <PanelNote className="text-faint">
            Add a course to see what to register for, and in what order.
          </PanelNote>
        ) : (
          <>
            <p className="px-4 py-2 text-muted text-xs">
              Register in this order: the sections most likely to fill go first.
              If one fills, try its backup, which also fits your schedule.
            </p>
            <SeatsFreshnessRow termId={termId} />
            <SectionHeader
              title="What to register for"
              count={
                readOnly
                  ? sections.length
                  : `${done} of ${sections.length} registered`
              }
            />
            <RegistrationChecklist
              planId={plan.id}
              termId={termId}
              sections={sections}
              registered={registered}
              seats={catalog?.seats?.seats ?? null}
              fit={fit}
              readOnly={readOnly}
            />
          </>
        )}

        {/* The panel's actions are one list (RULES §8; review r8: "Copy
            all" and "Add to your calendar" were two fills that faded
            between them): the fill slides from one to the other and waits
            over the header between them. */}
        <div className={GLIDE_GROUP}>
          <GlideFill items={ACTION_ROW} />
          {empty ? null : (
            // The checklist's own action: in its section, so nothing
            // divides it from the rows above (docs/RULES.md §8).
            <ActionRow
              icon={<Copy size={15} />}
              label="Copy all course and section codes"
              hint="One per line, like CMSC351 0101"
              onClick={() => void copySectionCodes(plan)}
            />
          )}

          <Watching termId={termId} />

          <SectionHeader title="After you register" />
          <ActionRow
            icon={<CalendarDays size={15} />}
            label="Add to your calendar (.ics)"
            hint={
              notPublished
                ? `${termName}'s dates aren't published yet. Check back once the provost posts the academic calendar.`
                : calendar.state === "error"
                  ? "The term's dates didn't load"
                  : empty
                    ? "Add a course first"
                    : "Weekly classes from the first day, with breaks and holidays skipped"
            }
            tooltip="Download a file for Google Calendar, Apple Calendar or Outlook"
            disabled={empty || !calendarReady || notPublished}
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
        </div>
        {calendar.state === "error" ? (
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
    </div>
  );
}

/** The sections you're watching for a seat, when there are any. */
function Watching({ termId }: { termId: TermId }) {
  const count = useSeatWatchList()?.length ?? 0;
  if (count === 0) return null;
  return (
    // A list of its own inside the actions' (no fill of the actions' over
    // it): its rows aren't the actions' rows.
    <section aria-label="Watching for a seat" className={GLIDE_GROUP}>
      <GlideFill items={NO_ITEMS} />
      <SectionHeader title="Watching for a seat" count={count} />
      <WatchingList termId={termId} className="px-4 py-1" />
    </section>
  );
}

function ActionRow({
  icon,
  label,
  hint,
  tooltip,
  disabled = false,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  hint: string;
  /** Only to say more than the label and hint do (docs/RULES.md §7). */
  tooltip?: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  const button = (
    <button
      type="button"
      onClick={disabled ? undefined : onClick}
      aria-disabled={disabled}
      // aria-disabled, not disabled: the tooltip and hint still explain why.
      className={cn(
        "flex w-full items-center gap-3 px-2 py-2 text-left",
        RADIUS.row,
      )}
    >
      <span className={cn("text-muted", disabled && "opacity-50")}>{icon}</span>
      <span className="min-w-0">
        <span
          className={cn("block font-medium text-sm", disabled && "text-muted")}
        >
          {label}
        </span>
        <span className="block text-muted text-xs">{hint}</span>
      </span>
    </button>
  );
  // A row of the panel's actions (RULES §8): inset 8px with the row's
  // corner, under the actions' gliding fill, never a square band edge to
  // edge (review round 7). A disabled one takes no fill.
  return (
    <div className="px-2">
      {tooltip ? (
        <WithTooltip label={tooltip} side="right">
          {button}
        </WithTooltip>
      ) : (
        button
      )}
    </div>
  );
}

/** What the actions' fill goes to: a row's button, unless it's disabled. */
const ACTION_ROW = "button:not([aria-disabled='true'])";
/** A list inside the actions' that takes no fill of theirs. */
const NO_ITEMS = "[data-glide-item][data-row-target]";
