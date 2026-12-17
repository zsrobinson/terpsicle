import { cn } from "cn";
import type { CourseCode, DeptCode, TermId } from "~/core/schema";
import { testudoCourseUrl } from "~/core/schema/keys";
import { campusTimeWords, relativeWords } from "~/core/words";
import {
  type CatalogFreshness as CatalogFreshnessValue,
  type SeatsFreshnessState,
  useCatalogFreshness,
  useNow,
  useSeatsFreshness,
} from "~/state/data-hooks";
import { OutsideLink } from "~/ui/outside-link";
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";

// When the data on screen is from, quietly (docs/ACCURACY.md): seat counts
// always say their time; course details only when they may be behind
// Testudo, with a way to the official page. Words carry it, never color
// alone, and each line is a focus stop so its tooltip opens from the
// keyboard.

/**
 * What a screen reader hears after "Seats as of 3 hours ago": the time on
 * College Park's clock (", at 2:30 PM"). When the words are already a day
 * or a date ("yesterday", "Sep 25"), only the clock is added.
 */
export function exactTimeSuffix(text: string, at: string): string {
  if (!at) return "";
  if (/(ago|just now)$/.test(text)) return `, at ${at}`;
  const clock = at.split(" at ").pop() ?? at;
  return ` at ${clock}`;
}

function seatsTip(
  state: SeatsFreshnessState,
  dept: DeptCode | null,
  at: string,
): string {
  switch (state) {
    case "loading":
      return "";
    case "live":
      // One line, so it fits under the card's foot, clear of "Check
      // Testudo" beside it and the description below (review round 9).
      return `Testudo's own counts, from ${at}`;
    case "behind":
      return `Testudo didn't answer for ${dept ?? "this department"} on the last check, so these are its counts from ${at}`;
    case "offline":
      return `You're offline: these are the last seat counts saved here, from ${at}`;
    case "archived":
      return "Past terms keep the seat counts they had at the end";
    case "unknown":
      return "Testudo hasn't given seat counts for this term yet";
  }
}

/**
 * How recent Testudo's count must be for the live dot. Overnight and between
 * registration windows Testudo can go hours without a new count: still the
 * latest there is, but "Seats as of 7 hours ago" in green read as live.
 */
export const LIVE_DOT_MS = 60 * 60_000;

/** "Seats as of 2 minutes ago", from Testudo's own time when it gave one. */
export function SeatsFreshness({
  termId,
  dept = null,
  asOf: given = null,
}: {
  termId: TermId;
  /** The department on screen, when its counts can be older than the term's. */
  dept?: DeptCode | null;
  /**
   * When the counts shown came from elsewhere (Plan's course facts): their
   * time, said as the scheduler says its own while the term's catalog
   * isn't loaded here (review round 25: Plan's card ended in an empty row).
   */
  asOf?: string | null;
}) {
  const now = useNow();
  const loaded = useSeatsFreshness(termId, dept);
  const fresh =
    loaded.state === "loading" && given
      ? {
          state: "live" as const,
          text: `Seats as of ${relativeWords(given, now)}`,
          asOf: given,
        }
      : loaded;
  if (!fresh.text) return null;
  const at = fresh.asOf ? campusTimeWords(fresh.asOf, now) : "";
  const recent =
    fresh.state === "live" &&
    fresh.asOf !== null &&
    now - Date.parse(fresh.asOf) <= LIVE_DOT_MS;
  return (
    <WithTooltip label={seatsTip(fresh.state, dept, at)}>
      <span
        // biome-ignore lint/a11y/noNoninteractiveTabindex: the tooltip needs a focus stop
        tabIndex={0}
        data-testid="seats-freshness"
        data-state={fresh.state}
        className={cn(
          "flex shrink-0 items-center gap-1.5 text-xs text-faint",
          RADIUS.mark,
        )}
      >
        {recent ? (
          <span
            aria-hidden="true"
            data-testid="seats-live"
            className={cn("size-1.5 bg-ok", RADIUS.dot)}
          />
        ) : null}
        {fresh.text}
        {at ? (
          <span className="sr-only">{exactTimeSuffix(fresh.text, at)}</span>
        ) : null}
      </span>
    </WithTooltip>
  );
}

function catalogTip(value: CatalogFreshnessValue, dept: DeptCode): string {
  switch (value.reason) {
    case "department":
      return `Testudo didn't answer for ${dept} when we last checked, so this is what it said at ${value.at}`;
    case "late":
      return `We haven't been able to check Testudo's course list since ${value.at}`;
    case "offline":
      return `You're offline: this is what was saved here, from Testudo at ${value.at}`;
  }
}

/**
 * "Course details from 5 hours ago · Check Testudo": only while a course's
 * details may be behind Testudo (its department couldn't be read, the
 * crawl is late, or this device is offline). Null otherwise.
 */
export function CatalogFreshness({
  termId,
  course,
}: {
  termId: TermId;
  course: CourseCode;
}) {
  const dept = course.slice(0, 4);
  const value = useCatalogFreshness(termId, dept);
  if (!value) return null;
  return (
    <p
      data-testid="catalog-freshness"
      data-reason={value.reason}
      className="flex min-w-0 flex-wrap items-center gap-x-1 text-xs text-muted"
    >
      <WithTooltip label={catalogTip(value, dept)}>
        <span
          // biome-ignore lint/a11y/noNoninteractiveTabindex: the tooltip needs a focus stop
          tabIndex={0}
          className={cn("", RADIUS.mark)}
        >
          {value.text}
          <span className="sr-only">
            {exactTimeSuffix(value.text, value.at)}
          </span>
        </span>
      </WithTooltip>
      <span aria-hidden="true">·</span>
      <WithTooltip
        label={`Testudo's Schedule of Classes is the official source: open ${course} there, in a new tab`}
      >
        <OutsideLink
          href={testudoCourseUrl(termId, course)}
          className="underline underline-offset-2 hover:text-fg"
        >
          Check Testudo
        </OutsideLink>
      </WithTooltip>
    </p>
  );
}

/**
 * The freshness line above a list of seat counts: course details' sections,
 * Courses, Register, a generated plan's courses and Problems. Every count
 * says when Testudo gave it; in course details (`course`), the details say
 * so too when they may be behind.
 */
export function SeatsFreshnessRow({
  termId,
  course,
  asOf = null,
}: {
  termId: TermId;
  course?: CourseCode;
  /** The counts' own time, where the term's catalog isn't loaded (Plan). */
  asOf?: string | null;
}) {
  return (
    <div className="flex min-h-7 shrink-0 flex-wrap items-center justify-end gap-x-3 gap-y-0.5 px-4 py-1">
      {course ? (
        <span className="mr-auto min-w-0">
          <CatalogFreshness termId={termId} course={course} />
        </span>
      ) : null}
      <SeatsFreshness
        termId={termId}
        dept={course ? course.slice(0, 4) : null}
        asOf={asOf}
      />
    </div>
  );
}
