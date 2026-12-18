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

/** The seat counts' time: the loaded term's, else the one given with them. */
function useSeats(termId: TermId, dept: DeptCode | null, given: string | null) {
  const now = useNow();
  const loaded = useSeatsFreshness(termId, dept);
  return loaded.state === "loading" && given
    ? {
        state: "live" as const,
        text: `Seats as of ${relativeWords(given, now)}`,
        asOf: given,
      }
    : loaded;
}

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
   * isn't loaded here (Plan's card ended in an empty row).
   */
  asOf?: string | null;
}) {
  const now = useNow();
  const fresh = useSeats(termId, dept, given);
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
          "flex shrink-0 items-center gap-1.5 text-muted text-xs",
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
 * The freshness line above a list of seat counts: Courses, Register, a
 * generated plan's courses and Problems. In course details (`course`) it's
 * the facts' last line instead, their provenance.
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
  if (course) return <Provenance termId={termId} course={course} asOf={asOf} />;
  return (
    <div className="flex min-h-7 shrink-0 flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-1">
      <SeatsFreshness termId={termId} asOf={asOf} />
    </div>
  );
}

/**
 * "Seats as of 2 minutes ago · Check Testudo": when Testudo's facts are
 * from, and its own page, the official one. While the course's details may
 * be behind too (its department couldn't be read, the crawl is late, or
 * this device is offline), it says both times: "Details Sep 25, seats Sep 24".
 */
export function Provenance({
  termId,
  course,
  asOf,
}: {
  termId: TermId;
  course: CourseCode;
  asOf: string | null;
}) {
  const now = useNow();
  const dept = course.slice(0, 4);
  const behind = useCatalogFreshness(termId, dept);
  const seats = useSeats(termId, dept, asOf);
  return (
    <p className="mt-1 flex min-h-6 flex-wrap items-center gap-x-1.5 text-muted text-xs">
      {behind ? (
        <WithTooltip label={catalogTip(behind, dept)}>
          <span
            // biome-ignore lint/a11y/noNoninteractiveTabindex: the tooltip needs a focus stop
            tabIndex={0}
            data-testid="catalog-freshness"
            data-reason={behind.reason}
            className={RADIUS.mark}
          >
            {behind.reason === "offline" ? "Offline · details " : "Details "}
            {relativeWords(behind.asOf, now)}
            <span className="sr-only">
              {exactTimeSuffix(relativeWords(behind.asOf, now), behind.at)}
            </span>
            {seats.asOf ? `, seats ${relativeWords(seats.asOf, now)}` : null}
          </span>
        </WithTooltip>
      ) : (
        <SeatsFreshness termId={termId} dept={dept} asOf={asOf} />
      )}
      {behind || seats.text ? <span aria-hidden="true">·</span> : null}
      <WithTooltip
        label={`Testudo's Schedule of Classes is the official source: open ${course} there, in a new tab`}
      >
        <OutsideLink
          href={testudoCourseUrl(termId, course)}
          className="underline decoration-hairline-strong underline-offset-4 transition-colors hover:text-fg max-md:min-h-11"
        >
          Check Testudo
        </OutsideLink>
      </WithTooltip>
    </p>
  );
}
