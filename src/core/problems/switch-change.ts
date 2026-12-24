import type {
  Day,
  Meeting,
  Message,
  Problem,
  SectionKey,
  SectionSnapshot,
  TimedMeeting,
} from "../schema";
import { type SeatsMap, seatCounts } from "../seats/seats";
import { datesText, days, joinParts, text, time } from "./messages";

// What a one-click switch does to the week, in a line under its button:
// "TuTh 3:30pm, F 10am · Open 12". Only what moves: the rest of the week is
// on screen beside it.

const timedOf = (meetings: readonly Meeting[]): TimedMeeting[] =>
  meetings.filter((m) => m.timed);

/** The days of `m` that `others` has nothing on that `same` accepts. */
function daysNotIn(
  m: TimedMeeting,
  others: readonly TimedMeeting[],
  same: (o: TimedMeeting) => boolean,
): Day[] {
  return m.days.filter(
    (d) => !others.some((o) => o.days.includes(d) && same(o)),
  );
}

/** "F 10am", or "F 10am–11:15am" where the start alone wouldn't say it. */
function when(m: TimedMeeting, on: readonly Day[], withEnd: boolean): Message {
  return [
    days(on),
    text(" "),
    time(m.start),
    ...(withEnd ? [text("–"), time(m.end)] : []),
  ];
}

/** The meetings of `after` that aren't in `before`, by day and time. */
function meetingsMoved(
  before: readonly TimedMeeting[],
  after: readonly TimedMeeting[],
): Message[] {
  return after.flatMap((m) => {
    const moved = daysNotIn(
      m,
      before,
      (o) => o.start === m.start && o.end === m.end,
    );
    if (moved.length === 0) return [];
    const newStart = daysNotIn(m, before, (o) => o.start === m.start);
    return [when(m, moved, newStart.length < moved.length)];
  });
}

const placeOf = (m: Meeting): string =>
  m.online
    ? "online"
    : m.building
      ? `in ${m.building}${m.room ? ` ${m.room}` : ""}`
      : "";

const DROPS = "Drops ";

function timesChange(before: SectionSnapshot, after: SectionSnapshot): Message {
  const was = timedOf(before.meetings);
  const now = timedOf(after.meetings);
  if (now.length === 0)
    return [
      text(
        after.delivery === "online-async"
          ? "Online with no set times"
          : "No set times",
      ),
    ];
  const moved = meetingsMoved(was, now);
  if (moved.length > 0) return joinParts(moved, ", ");
  const gone = meetingsMoved(now, was);
  if (gone.length > 0) return [text(DROPS), ...joinParts(gone, ", ")];
  const places = [
    ...new Set(
      now
        .filter((m) => !was.some((o) => placeOf(o) === placeOf(m)))
        .map(placeOf),
    ),
  ];
  // Two new rooms are the section's own story; one fits the line.
  const [place] = places;
  return [
    text(place && places.length === 1 ? `Same times, ${place}` : "Same times"),
  ];
}

/** Before a fix's open seats: "TuTh 3:30pm · Open 12". */
const OPEN = " · Open ";

/** What switching from `before` to `after` changes, with its open seats. */
export function switchChange(
  before: SectionSnapshot,
  after: SectionSnapshot,
  seats: SeatsMap | null,
  key: SectionKey,
): Message {
  const counts = seatCounts(seats, key);
  const change = timesChange(before, after);
  const dates = datesText(after.dates);
  // The other half of the term, whatever the hours: said last, "Same times,
  // Mar 22–May 7", and as its own fact after what it drops.
  const drops = change[0]?.kind === "text" && change[0].text === DROPS;
  return [
    ...change,
    ...(dates === datesText(before.dates)
      ? []
      : [text(`, ${drops ? "meets " : ""}${dates}`)]),
    ...(counts ? [text(`${OPEN}${counts.open}`)] : []),
  ];
}

/**
 * The problems (by id) whose switch a problem above them already offers: one
 * switch often solves several, and it's one button. `problems` in the order
 * they're listed.
 */
export function fixesOfferedAbove(
  problems: readonly Problem[],
): ReadonlySet<string> {
  const offered = new Set<SectionKey>();
  const repeats = new Set<string>();
  for (const { id, fix } of problems) {
    if (fix?.kind !== "switch") continue;
    if (offered.has(fix.sectionKey)) repeats.add(id);
    else offered.add(fix.sectionKey);
  }
  return repeats;
}

/** Problems about a seat count. */
const SEAT_KINDS: ReadonlySet<Problem["kind"]> = new Set([
  "full",
  "few-seats",
  "watching",
]);

/**
 * Whether a list of problems gives a seat count, which then says when
 * Testudo counted it: a problem about seats, or a fix's "Open 12" where
 * `fixes` are offered (not on a shared schedule).
 */
export function saysSeats(
  problems: readonly Problem[],
  { fixes = true }: { fixes?: boolean } = {},
): boolean {
  return problems.some(
    ({ kind, fix }) =>
      SEAT_KINDS.has(kind) ||
      (fixes &&
        fix?.kind === "switch" &&
        fix.change.some((p) => p.kind === "text" && p.text.startsWith(OPEN))),
  );
}
