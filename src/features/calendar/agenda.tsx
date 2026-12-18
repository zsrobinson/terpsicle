import { cn } from "cn";
import { CalendarDays, List, MapPin, Undo2 } from "lucide-react";
import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { PROBLEM_ICON } from "~/components/problem-icons";
import { DayAgendaSkeleton } from "~/components/workbench/day-agenda-skeleton";
import {
  type Connection,
  type CourseCode,
  CourseCodeSchema,
  type Day,
  parseSectionKey,
} from "~/core/schema";
import { userClock } from "~/core/time/clock";
import {
  DAY_LONG_NAMES,
  DAY_SHORT_NAMES,
  formatTime,
  formatTimeRange,
  spokenTimeRange,
} from "~/core/time/format";
import { dateSpansIntersect, timesOverlap } from "~/core/time/week";
import { VERDICT_WORDS } from "~/core/travel";
import { openBlock } from "~/features/blocks/actions";
import { undo } from "~/features/schedule/actions";
import { openDrill } from "~/features/schedule/schedule-nav";
import { modKey } from "~/lib/shortcuts";
import { verdictText } from "~/lib/verdict-tone";
import { useCampus, useClockValue } from "~/state/data-hooks";
import { useUi } from "~/state/ui-store";
import { RADIUS } from "~/ui/radius";
import { SegmentedControl } from "~/ui/segmented-control";
import { WithTooltip } from "~/ui/tooltip";

export { DayAgendaSkeleton };

import { badgeLabel, classLabel } from "./labels";
import type { BlockEntry, CalendarModel, ClassEntry, Pill } from "./layout";
import { removedStyle, tintStyle } from "./tint";
import { VERDICT_ICON, WalkBadgeFace } from "./walk-face";

const OverlapIcon = PROBLEM_ICON.overlap;

// A phone's day (docs/design/hybrid.md §2): the plan's classes and blocks on
// one day, in time order, with the walk between back-to-back classes. The
// week's grid is a tap away (Day | Week); a course's sections, a previewed
// plan and large text are the week's own, so the calendar shows the grid
// for those (calendar.tsx). Times, rooms and buildings are Testudo's, as the
// grid draws them; walks are Terpsicle's estimate and say so.

/** The phone calendar's view switch: Day (the default) or Week. */
export function CalendarViewSwitch({ className }: { className?: string }) {
  const view = useUi((s) => s.calendarView);
  const setView = useUi((s) => s.setCalendarView);
  return (
    <SegmentedControl
      label="Calendar view"
      value={view}
      onValueChange={setView}
      // On a small phone, icons: the five days need the room beside them
      // (the days scrolled sideways at 375 and 390).
      options={[
        {
          value: "day",
          label: <Narrow words="Day" icon={<List aria-hidden="true" />} />,
          ariaLabel: "Day",
          hint: "One day's classes, in order",
        },
        {
          value: "week",
          label: (
            <Narrow words="Week" icon={<CalendarDays aria-hidden="true" />} />
          ),
          ariaLabel: "Week",
          hint: "The whole week on a grid",
        },
      ]}
      // Its icons need no more than Rhea's own tab padding.
      className={cn("max-[419.98px]:[&_button]:px-2", className)}
    />
  );
}

/** Words, or an icon in their place below 420px. */
function Narrow({ words, icon }: { words: string; icon: ReactNode }) {
  return (
    <>
      <span className="max-[419.98px]:hidden">{words}</span>
      <span className="flex min-[420px]:hidden">{icon}</span>
    </>
  );
}

/** Today's weekday, or Monday on a weekend: where the agenda opens. */
export function defaultAgendaDay(days: readonly Day[], today: Day): Day {
  if (days.includes(today)) return today;
  return days[0] ?? "M";
}

/**
 * The weekday `now` falls on, on the person's own clock: Home's today
 * comes from the same `userClock`, so the two agree. `timeZone` for tests.
 */
export function weekdayAt(now: Date, timeZone?: string): Day {
  return userClock(now.getTime(), timeZone).weekday;
}

/**
 * Today's weekday, kept right past midnight: the app's clock
 * (`useClockValue`), which re-renders only as the day changes.
 */
export function useWeekday(): Day {
  return useClockValue(readWeekday);
}

const readWeekday = (now: number): Day => weekdayAt(new Date(now));

interface AgendaProps {
  model: CalendarModel;
  /** Whether the week's grid has room (large text leaves it none). */
  weekFits: boolean;
  /** How much a half-open drawer covers, so the last class can scroll clear. */
  bottomInset: number;
  /** Course titles, from the term's catalog. */
  titleOf: (code: CourseCode) => string | null;
  registered: ReadonlySet<string>;
  watched: ReadonlySet<string> | null;
}

export function DayAgenda({
  model,
  titleOf,
  registered,
  watched,
  weekFits,
  bottomInset,
}: AgendaProps) {
  const chosen = useUi((s) => s.agendaDay);
  const setDay = useUi((s) => s.setAgendaDay);
  // Where it opens, and what's truly today: on a weekend it opens on
  // Monday, which is then "Mon", never "Today".
  const today = useWeekday();
  const first = defaultAgendaDay(model.days, today);
  const day = chosen && model.days.includes(chosen) ? chosen : first;
  const column = model.columns.find((c) => c.day === day);
  // The walks come with the campus map. The list draws once they're in,
  // or after the cut-off without them: a walk known later never inserts a
  // line (one came at 4.3s and dropped MATH240 40px); it's
  // a badge on the class it goes to, as on the week.
  const { state: campus } = useCampus(false);
  const classes = (column?.entryItems ?? []).filter(
    (e) => e.kind === "class" && !e.removed,
  ).length;
  const walkMode = useWalkMode(
    classes < 2 || campus === "ready" || campus === "error",
    day,
  );
  const pills = column?.pills ?? [];
  const rows = agendaRows(
    column?.entryItems ?? [],
    walkMode === "lines" ? pills : [],
  );
  const clashes = agendaOverlaps(column?.entryItems ?? []);
  if (walkMode === "waiting") return <DayAgendaSkeleton weekFits={weekFits} />;
  const count = (d: Day) =>
    model.columns
      .find((c) => c.day === d)
      ?.entryItems.filter((e) => e.kind === "class" && !e.removed).length ?? 0;
  return (
    <section
      aria-label={`${DAY_LONG_NAMES[day]}'s classes`}
      data-agenda=""
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="flex shrink-0 flex-wrap items-center gap-2 px-3 pt-2 pb-1">
        <SegmentedControl
          label="Day"
          value={day}
          onValueChange={setDay}
          className={cn(
            // Never a sideways scroll: on a small phone the days fit, with
            // room to spare, down to 320 (e2e/phone-day.spec.ts).
            "min-w-0 flex-1",
            // Five equal columns as wide as "Today" don't fit beside Day and
            // Week on a small phone: there, each day is as wide as its word
            // and the room left is shared out (review round 4, at 375px).
            "max-[419.98px]:auto-cols-auto max-[419.98px]:[&_button]:min-w-fit max-[419.98px]:[&_button]:px-1",
          )}
          options={model.days.map((d) => {
            const n = count(d);
            return {
              value: d,
              // Today by its word where there's room; on a small phone its
              // short name with a dot, as wide as the other days.
              label:
                d === today ? (
                  <>
                    <span className="max-[419.98px]:hidden">Today</span>
                    <span className="relative min-[420px]:hidden">
                      {DAY_SHORT_NAMES[d]}
                      <span
                        aria-hidden="true"
                        className={cn(
                          "-bottom-1 -translate-x-1/2 absolute left-1/2 size-1 bg-current",
                          RADIUS.dot,
                        )}
                      />
                    </span>
                  </>
                ) : (
                  DAY_SHORT_NAMES[d]
                ),
              ariaLabel: `${DAY_LONG_NAMES[d]}${d === today ? ", today" : ""}, ${n} ${n === 1 ? "class" : "classes"}`,
              hint: `${DAY_LONG_NAMES[d]}'s classes`,
            };
          })}
        />
        {/* At large text the week has no room: Day is the only view. */}
        {weekFits ? <CalendarViewSwitch /> : null}
      </div>
      <div
        data-agenda-scroll=""
        // 4px over the first class, the room its focus ring takes.
        className="scroll-thin min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-3 pt-1 pb-4"
      >
        {rows.length === 0 ? (
          <p className="emph-secondary py-6 text-center text-sm">
            Nothing on {DAY_LONG_NAMES[day]}.
          </p>
        ) : (
          <ol className="flex flex-col">
            {rows.map(({ item, walks }, i) => (
              <li key={item.key} className="flex flex-col">
                {walks.map((w) => (
                  <WalkLine
                    key={w.connection.id}
                    connection={w.connection}
                    from={w.from}
                  />
                ))}
                {i > 0 && walks.length === 0 ? <span className="h-2" /> : null}
                {item.kind === "class" && item.removed ? (
                  <RemovedCard entry={item} />
                ) : item.kind === "class" ? (
                  <ClassCard
                    entry={item}
                    title={titleOf(item.courseCode)}
                    registered={registered.has(item.sectionKey)}
                    watching={watched?.has(item.sectionKey) ?? false}
                    overlaps={clashes.get(item.key) ?? []}
                    lateWalks={
                      walkMode === "badges" ? lateWalksInto(item, pills) : []
                    }
                  />
                ) : (
                  <BlockCard entry={item} />
                )}
              </li>
            ))}
          </ol>
        )}
        <p className="emph-meta pt-4 text-center">
          Times and rooms as Testudo lists them. Walk times are Terpsicle
          estimates.
        </p>
        {bottomInset > 0 ? (
          <div aria-hidden="true" style={{ height: bottomInset }} />
        ) : null}
      </div>
    </section>
  );
}

/** How long the list waits for its walks before it draws without them. */
const WALKS_CUTOFF_MS = 2500;

/**
 * Whether the day's walks draw as lines ("lines": they were in when the
 * list first drew), as badges ("badges": the list drew at the cut-off
 * without them), or not yet ("waiting"). Once decided it holds for the
 * view, so nothing the walks bring later moves the list.
 */
function useWalkMode(known: boolean, day: Day): "waiting" | "lines" | "badges" {
  // Decided afresh for each day shown: a day with one class decides at
  // once, and that mustn't stand for the next day picked.
  const [held, setHeld] = useState<{
    day: Day;
    mode: "waiting" | "lines" | "badges";
  }>({ day, mode: known ? "lines" : "waiting" });
  const mode = held.day === day ? held.mode : known ? "lines" : "waiting";
  useEffect(() => {
    if (held.day !== day) {
      setHeld({ day, mode });
      return;
    }
    if (mode !== "waiting") return;
    if (known) {
      setHeld({ day, mode: "lines" });
      return;
    }
    const cutoff = window.setTimeout(
      () => setHeld({ day, mode: "badges" }),
      WALKS_CUTOFF_MS,
    );
    return () => window.clearTimeout(cutoff);
  }, [known, mode, day, held.day]);
  return mode;
}

/** The tight or not-enough walks into a class, worst first. */
function lateWalksInto(entry: ClassEntry, pills: readonly Pill[]) {
  return pills
    .map((p) => p.connection)
    .filter(
      (c) =>
        isTo(c, entry) &&
        (c.verdict === "tight" || c.verdict === "insufficient"),
    )
    .sort((a, b) =>
      a.verdict === b.verdict ? 0 : a.verdict === "insufficient" ? -1 : 1,
    );
}

/** A walk line above a class: its walk, and where from when that isn't the card above. */
export interface AgendaWalk {
  connection: Connection;
  /** The class it leaves from, named where it isn't the card just above; null where it is. */
  from: CourseCode | null;
}

const isFrom = (c: Connection, e: ClassEntry | BlockEntry) =>
  e.kind === "class" &&
  !e.removed &&
  e.sectionKey === c.from.sectionKey &&
  e.end === c.from.time;
const isTo = (c: Connection, e: ClassEntry | BlockEntry) =>
  e.kind === "class" &&
  !e.removed &&
  e.sectionKey === c.to.sectionKey &&
  e.start === c.to.time;

/**
 * A phone's day, in order, each class with the walks into it above it.
 * Classes at the same time go in the order that puts
 * each walk between its own two classes where it can. A walk sits between
 * its own two cards; one whose earlier class isn't the card above (two
 * classes at once leave two ways) names it, and only when it's tight or
 * there isn't enough time: Problems' Walks list the rest. Matched by section and
 * time, never by time alone ("~1 min walk" from CMSC330
 * to CMSC351 sat under PSYC100, and STAT400's "Tight" was CMSC351's). Pure.
 */
export function agendaRows(
  entries: readonly (ClassEntry | BlockEntry)[],
  pills: readonly Pill[],
): { item: ClassEntry | BlockEntry; walks: AgendaWalk[] }[] {
  const items = [...entries].sort((a, b) => a.start - b.start || a.end - b.end);
  // Of the classes starting together, the one the card above walks to next.
  for (let i = 1; i < items.length; i += 1) {
    const prev = items[i - 1];
    if (!prev) continue;
    const j = items.findIndex(
      (e, k) =>
        k >= i &&
        e.start === items[i]?.start &&
        pills.some((p) => isFrom(p.connection, prev) && isTo(p.connection, e)),
    );
    const next = items[j];
    if (j > i && next) {
      items.splice(j, 1);
      items.splice(i, 0, next);
    }
  }
  return items.map((item, i) => {
    const prev = items[i - 1];
    const into = pills.map((p) => p.connection).filter((c) => isTo(c, item));
    const joined = prev ? into.filter((c) => isFrom(c, prev)) : [];
    const named = into.filter(
      (c) =>
        !joined.includes(c) &&
        (c.verdict === "tight" || c.verdict === "insufficient"),
    );
    return {
      item,
      walks: [
        ...named.map((c) => ({
          connection: c,
          from: parseSectionKey(c.from.sectionKey)?.courseCode ?? null,
        })),
        ...joined.map((c) => ({ connection: c, from: null })),
      ],
    };
  });
}

/**
 * What each class on the day overlaps, by its card's key: the other
 * classes' codes and the blocks' labels, in the day's order, each once
 * (STAT400 and CMSC351, both 10–10:50am, were listed one
 * after the other with nothing saying they clash). A class ending as the
 * next starts doesn't overlap it, and a summer section's dates must meet.
 * A class just removed overlaps nothing. Pure.
 */
export function agendaOverlaps(
  entries: readonly (ClassEntry | BlockEntry)[],
): Map<string, string[]> {
  const live = [...entries]
    .filter((e) => !(e.kind === "class" && e.removed))
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const out = new Map<string, string[]>();
  for (const e of live) {
    if (e.kind !== "class") continue;
    const names = live
      .filter(
        (o) =>
          o !== e &&
          !(o.kind === "class" && o.sectionKey === e.sectionKey) &&
          timesOverlap(o, e) &&
          (o.kind === "block" || dateSpansIntersect(o.dates, e.dates)),
      )
      .map((o) => (o.kind === "class" ? o.courseCode : o.label));
    const unique = [...new Set(names)];
    if (unique.length > 0) out.set(e.key, unique);
  }
  return out;
}

/** "STAT400", "STAT400 and Lunch", "STAT400, MATH240 and Lunch". */
function listWords(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** `listWords`, with a course code set as one (`ident`) and a block's label as words. */
function ListOf({ names }: { names: readonly string[] }) {
  return names.map((name, i) => (
    <span key={name}>
      {i === 0 ? "" : i === names.length - 1 ? " and " : ", "}
      <span className={cn(CourseCodeSchema.safeParse(name).success && "ident")}>
        {name}
      </span>
    </span>
  ));
}

/** The time column's two lines: "11:30", "am" (the clock words, `formatTime`). */
function TimeColumn({ start }: { start: number }) {
  const words = formatTime(start);
  const clock = words.slice(0, -2);
  const half = words.slice(-2);
  return (
    <span
      aria-hidden="true"
      className="tnum w-12 shrink-0 pt-2 text-right leading-tight"
    >
      <span className="block font-semibold text-sm">{clock}</span>
      <span className="block text-muted text-xs">{half}</span>
    </span>
  );
}

function ClassCard({
  entry,
  title,
  registered,
  watching,
  overlaps = [],
  lateWalks = [],
}: {
  entry: ClassEntry;
  title: string | null;
  registered: boolean;
  watching: boolean;
  /** What else on the day meets at the same time: said in words. */
  overlaps?: readonly string[];
  /** Walks into it known after the list drew: its corner badge. */
  lateWalks?: readonly Connection[];
}) {
  const worst = lateWalks[0]?.verdict;
  const place = entry.online
    ? "Online"
    : [entry.building, entry.room].filter(Boolean).join(" ");
  const kind =
    entry.meetingKind === "discussion"
      ? "Discussion"
      : entry.meetingKind === "lab"
        ? "Lab"
        : null;
  return (
    <div className="flex gap-2">
      <TimeColumn start={entry.start} />
      <WithTooltip label={`See ${entry.courseCode}'s sections`}>
        <button
          type="button"
          onClick={() =>
            openDrill({ kind: "course", courseCode: entry.courseCode })
          }
          aria-label={`${classLabel(entry)}${overlaps.length > 0 ? `, overlaps ${listWords(overlaps)}` : ""}${registered ? ", registered" : ""}${watching ? ", watching for a seat" : ""}${lateWalks.length > 0 ? `. ${badgeLabel(lateWalks)}` : ""}`}
          data-course={entry.courseCode}
          // Its section and times, for a walk line's test to find its classes.
          data-at={`${entry.sectionKey}@${entry.start}-${entry.end}`}
          className={cn(
            "relative flex min-h-14 min-w-0 flex-1 flex-col gap-0.5 border px-3 py-2 text-left",
            RADIUS.rowMulti,
            worst && "pr-7",
          )}
          style={tintStyle(entry.color)}
        >
          {worst === "tight" || worst === "insufficient" ? (
            <WalkBadgeFace
              verdict={worst}
              className="right-1.5 bottom-1.5 size-4"
            />
          ) : null}
          <span className="flex items-baseline gap-2">
            <span className="ident font-semibold text-sm">
              {entry.courseCode}
            </span>
            <span className="ident text-xs opacity-80">
              {entry.sectionCode}
            </span>
            {kind ? (
              <span className="ml-auto text-xs opacity-80">{kind}</span>
            ) : null}
          </span>
          {/* The whole title, wrapping on a narrow phone, never cut. */}
          {title ? <span className="text-pretty text-xs">{title}</span> : null}
          <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs opacity-80">
            <span className="tnum whitespace-nowrap">
              {formatTimeRange(entry.start, entry.end)}
            </span>
            {place ? (
              <span className="flex items-center gap-1 whitespace-nowrap">
                <MapPin size={12} aria-hidden="true" />
                <span className="ident">{place}</span>
              </span>
            ) : null}
            {registered ? <span>Registered</span> : null}
            {watching ? <span>Watching for a seat</span> : null}
          </span>
          {/* The clash in words with its icon, never colour alone, as the
              grid's overlap and Problems say it. */}
          {overlaps.length > 0 ? (
            <span
              data-overlaps=""
              className="flex items-start gap-1 font-medium text-xs"
            >
              <OverlapIcon
                size={12}
                aria-hidden="true"
                className="mt-0.5 shrink-0"
              />
              <span className="min-w-0 text-pretty">
                Overlaps <ListOf names={overlaps} />
              </span>
            </span>
          ) : null}
        </button>
      </WithTooltip>
    </div>
  );
}

/** A class just removed (10C): its place in the day, with Undo. */
function RemovedCard({ entry }: { entry: ClassEntry }) {
  return (
    <div className="flex gap-2">
      <TimeColumn start={entry.start} />
      <div
        data-removed={entry.courseCode}
        className={cn(
          "flex min-h-14 min-w-0 flex-1 items-center gap-3 border border-dashed px-3 py-2",
          RADIUS.rowMulti,
        )}
        style={removedStyle(entry.color)}
      >
        <span className="min-w-0 flex-1 text-muted text-xs">
          <span className="ident font-semibold line-through">
            {entry.courseCode}
          </span>{" "}
          removed
        </span>
        <WithTooltip
          label={`Put ${entry.courseCode} back`}
          shortcut={modKey("Z")}
        >
          <button
            type="button"
            onClick={() => undo("place")}
            aria-label={`Undo removing ${entry.courseCode}`}
            className={cn(
              "flex h-11 shrink-0 items-center gap-1.5 border border-hairline-strong bg-raised px-3 font-medium text-sm text-fg transition-colors hover:bg-hover",
              RADIUS.control,
            )}
          >
            <Undo2 size={13} aria-hidden="true" />
            Undo
          </button>
        </WithTooltip>
      </div>
    </div>
  );
}

function BlockCard({ entry }: { entry: BlockEntry }) {
  return (
    <div className="flex gap-2">
      <TimeColumn start={entry.start} />
      <WithTooltip label="Edit this block">
        <button
          type="button"
          onClick={() => openBlock(entry.blockId)}
          aria-label={`${entry.label}, ${spokenTimeRange(entry.start, entry.end)}, a block`}
          className={cn(
            "stripes flex min-h-12 min-w-0 flex-1 flex-col justify-center border border-hairline-strong px-3 py-2 text-left",
            RADIUS.rowMulti,
          )}
        >
          <span className="font-medium text-sm">{entry.label}</span>
          <span className="tnum text-muted text-xs">
            {formatTimeRange(entry.start, entry.end)}
          </span>
        </button>
      </WithTooltip>
    </div>
  );
}

/**
 * The walk between two classes, on one line from 320 to 430px, its icon
 * at one left edge whatever the verdict (lines
 * wrapped an orphan "time" or "Tight", 32px tall, and a tight line's
 * words started 17px right of a fine one's). The words are the longest
 * form that fits, as measured (`OneLine`): "~8 min walk · 10 min between
 * · Tight", else "~8 of 10 min · Tight", from a class other than the card
 * above with its code ("From ENGL101 · …", else "ENGL101 · …", else at
 * 320px "ENGL101 · Not enough time", its minutes a tap away). Tight and
 * not enough time are said in words, the verdict's icon and its tone
 * (Problems'), never colour alone. An estimate, so "~" and
 * "About". Opens the connection's details, as the grid's pill does.
 */
function WalkLine({
  connection: c,
  from,
}: {
  connection: Connection;
  from: CourseCode | null;
}) {
  const worry = c.verdict === "tight" || c.verdict === "insufficient";
  const verdict = worry ? VERDICT_WORDS[c.verdict] : null;
  const Icon = VERDICT_ICON[c.verdict];
  const walk = c.walkMinutes;
  const about = (
    <>
      <span aria-hidden="true">~</span>
      <span className="sr-only">About </span>
    </>
  );
  const tail = verdict ? ` · ${verdict}` : "";
  const origin = (long: boolean) =>
    from ? (
      <>
        {long ? "From " : ""}
        <span className="ident">{from}</span> ·{" "}
      </>
    ) : null;
  const forms: ReactNode[] =
    walk === null
      ? [`${c.from.building} to ${c.to.building}: no walk time`]
      : [
          <>
            {origin(true)}
            {about}
            {walk} min walk · {c.gapMinutes} min between{tail}
          </>,
          <>
            {origin(true)}
            {about}
            {walk} of {c.gapMinutes} min{tail}
          </>,
          <>
            {origin(false)}
            {about}
            {walk} of {c.gapMinutes} min{tail}
          </>,
          // The narrowest phone, from another class: where from and the
          // verdict; its minutes are a tap away.
          ...(from && verdict
            ? [
                <>
                  <span className="ident">{from}</span> · {verdict}
                  <span className="sr-only">
                    , about {walk} of {c.gapMinutes} min
                  </span>
                </>,
              ]
            : []),
        ];
  return (
    // Under the cards, past the time column.
    <div className="flex min-w-0 gap-2">
      <span aria-hidden="true" className="w-12 shrink-0" />
      <WithTooltip label="See the walk's details">
        <button
          type="button"
          onClick={() => openDrill({ kind: "connection", connectionId: c.id })}
          data-walk-line=""
          data-verdict={c.verdict}
          data-from={`${c.from.sectionKey}@${c.from.time}`}
          data-to={`${c.to.sectionKey}@${c.to.time}`}
          className={cn(
            "hit my-1 flex min-h-8 min-w-0 max-w-full items-center gap-1.5 self-start px-1.5 text-left text-xs",
            RADIUS.control,
            worry ? cn("font-medium", verdictText(c.verdict)) : "text-muted",
          )}
        >
          <Icon size={14} aria-hidden="true" className="shrink-0" />
          <OneLine forms={forms} />
        </button>
      </WithTooltip>
    </div>
  );
}

/**
 * The first of `forms` that fits its line whole, as laid out: each is
 * tried in order before the browser paints, and the room it's weighed in
 * is the line's own, so a phone turned or a window resized weighs them
 * again. Never wrapped, never cut while a shorter form fits.
 */
function OneLine({ forms }: { forms: readonly ReactNode[] }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [pick, setPick] = useState(0);
  const [room, setRoom] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() =>
      setRoom(el.parentElement?.parentElement?.clientWidth ?? 0),
    );
    if (el.parentElement?.parentElement)
      observer.observe(el.parentElement.parentElement);
    return () => observer.disconnect();
  }, []);
  // A new room: weigh them again from the longest.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `room` is the trigger
  useLayoutEffect(() => setPick(0), [room]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || pick >= forms.length - 1) return;
    if (el.scrollWidth > el.clientWidth + 0.5) setPick(pick + 1);
  });
  return (
    <span
      ref={ref}
      className="min-w-0 overflow-hidden whitespace-nowrap"
      data-walk-form={pick}
    >
      {forms[pick]}
    </span>
  );
}
