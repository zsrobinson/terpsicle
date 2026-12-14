import { cn } from "cn";
import { Bell } from "lucide-react";
import type { CSSProperties } from "react";
import { tintStyle } from "~/features/calendar/tint";
import { WalkBadgeFace } from "~/features/calendar/walk-face";
import { meetingKindWords } from "~/features/course-details/words";
import { RADIUS } from "~/ui/radius";
import {
  clock,
  clockRange,
  type DemoState,
  FULL_SECTION,
  PLAN_A,
  placedSection,
  WEEKDAYS,
  WORK_BLOCK,
  walksOf,
  weekEntries,
} from "./plan-a";

// Plan A's week, drawn the way the scheduler draws it (src/features/
// calendar): tinted blocks at a block's corner (RADIUS.block) with the code in mono, the times and room
// under it, overlapping classes side by side, the tight walk as a warning
// badge on the class it goes to and the Work block hatched. It's a picture, not
// the calendar: one label says the whole week to a screen reader, and
// nothing in it takes a click. Sizes come from marketing.css (`--mk-hour`),
// so the server's HTML already has the final layout.

/** The hours on screen: 8am to 5pm. Every Plan A class fits in them. */
export const FIRST_HOUR = 8;
export const LAST_HOUR = 17;

/** `calc()` for a time's distance from the top of the hours. */
function y(minutes: number): string {
  return `calc(var(--mk-hour) * ${((minutes - FIRST_HOUR * 60) / 60).toFixed(4)})`;
}

function h(start: number, end: number): string {
  return `calc(var(--mk-hour) * ${((end - start) / 60).toFixed(4)} - 2px)`;
}

/** The week in words, for the one label a screen reader hears. */
export function weekWords(state: DemoState): string {
  const parts = PLAN_A.map(
    (c) => `${c.code} ${placedSection(state, c.code).code}`,
  );
  return `Schedule A's week: ${parts.join(", ")}, and work on Friday afternoon.`;
}

export function Week({
  state,
  className,
}: {
  state: DemoState;
  className?: string;
}) {
  const entries = weekEntries(state);
  const walks = walksOf(state);
  const hours = LAST_HOUR - FIRST_HOUR;
  return (
    <div
      role="img"
      aria-label={weekWords(state)}
      data-week=""
      className={cn("mk-week text-fg", className)}
    >
      <div className="mk-week-days border-hairline border-b text-muted text-xs">
        <span />
        {WEEKDAYS.map((d) => (
          <span key={d} className="border-hairline border-l text-center">
            {d}
          </span>
        ))}
      </div>
      <div
        className="mk-week-body"
        style={{ height: `calc(var(--mk-hour) * ${hours})` } as CSSProperties}
      >
        <div className="relative">
          {Array.from({ length: hours }, (_, k) => FIRST_HOUR + k).map(
            (hour) => (
              <span
                key={hour}
                className="ident absolute right-1 text-2xs text-muted"
                style={{ top: y(hour * 60) }}
              >
                {clock(hour * 60)}
              </span>
            ),
          )}
        </div>
        {WEEKDAYS.map((name, day) => (
          <div key={name} className="mk-week-col border-hairline border-l">
            {entries
              .filter((e) => e.day === day)
              .map((e) => {
                const badged = walks.some(
                  (w) =>
                    w.day === day &&
                    w.to.code === e.course.code &&
                    w.to.start === e.start,
                );
                const watched =
                  state.watching &&
                  e.course.code === FULL_SECTION.course &&
                  e.section.code === FULL_SECTION.section;
                return (
                  <div
                    key={e.id}
                    data-course={e.course.code}
                    data-lanes={e.lanes}
                    data-badged={badged ? "" : undefined}
                    // How many lines fit, as the scheduler decides it: the
                    // code always, then the time, then the room.
                    data-size={
                      e.end - e.start >= 70
                        ? "l"
                        : e.end - e.start >= 45
                          ? "m"
                          : "s"
                    }
                    className={cn(
                      "mk-block absolute flex flex-col overflow-hidden border px-1.5 py-1",
                      RADIUS.block,
                    )}
                    style={{
                      ...tintStyle(e.course.color),
                      top: y(e.start),
                      height: h(e.start, e.end),
                      left: `calc(${(e.lane / e.lanes) * 100}% + 2px)`,
                      width: `calc(${100 / e.lanes}% - 4px)`,
                    }}
                  >
                    {/* The words keep their top, badge or not: the walk's
                        badge sits in the bottom right corner, as the
                        scheduler's does. A phone's line-tall blocks have no
                        room for it: there the walk is Problems' alone
                        (marketing.css), as the scheduler keeps it where a
                        block can't hold its badge. */}
                    <span className="flex items-baseline gap-1 text-2xs">
                      {/* Side by side on a phone, the code stacks, as
                          the scheduler's narrow blocks do. */}
                      <span className="mk-code ident shrink-0 font-semibold">
                        <span>{e.course.code.slice(0, 4)}</span>
                        <span>{e.course.code.slice(4)}</span>
                      </span>
                      {e.kind ? (
                        // The kind, whole, beside the code where both fit
                        // one line ("CMSC330 Discussion"), as the
                        // scheduler's blocks say it (entries.tsx,
                        // `kindPlace`); never "Dis" or any piece of it
                        // (owner, review round 15; marketing.css).
                        <span
                          data-kind=""
                          className="mk-block-line mk-kind-beside whitespace-nowrap opacity-80"
                        >
                          {meetingKindWords(e.kind).long}
                        </span>
                      ) : null}
                      {watched ? (
                        <Bell
                          size={9}
                          fill="currentColor"
                          aria-hidden="true"
                          className="mk-pop ml-auto shrink-0 self-center"
                        />
                      ) : null}
                    </span>
                    {e.kind ? (
                      // Else on its own line under the code, where the
                      // block has that line and the word fits it; else
                      // the code alone, and the label says the kind.
                      <span
                        data-kind=""
                        className="mk-block-line mk-kind-below whitespace-nowrap text-2xs opacity-80"
                      >
                        {meetingKindWords(e.kind).long}
                      </span>
                    ) : null}
                    {e.lanes > 1 ? (
                      // Two classes side by side: the start time whole
                      // where it fits ("9:30am"), else none, as the
                      // scheduler's blocks say it; never "9:30a…", and
                      // never digits alone beside "10–10:50am" (review
                      // rounds 12 and 13; marketing.css).
                      <span className="mk-block-line mk-block-time tnum whitespace-nowrap text-2xs opacity-80">
                        {clock(e.start)}
                      </span>
                    ) : (
                      <span className="mk-block-line mk-block-time tnum truncate text-2xs opacity-80">
                        <span className="mk-time-range">
                          {clockRange(e.start, e.end)}
                        </span>
                        {/* Beside a walk's badge in a narrow block, the
                            start alone, as the scheduler gives way: the
                            range ran 3px under the badge at 1024px (review
                            round 15; marketing.css). */}
                        {badged ? (
                          <span className="mk-time-start">
                            {clock(e.start)}
                          </span>
                        ) : null}
                      </span>
                    )}
                    <span className="mk-block-line mk-block-place truncate text-2xs opacity-80">
                      {e.place}
                    </span>
                    {badged ? (
                      // The calendar's walk badge (entries.tsx, TravelBadge):
                      // a tight walk with no room for its pill in a 10-minute
                      // gap, in the bottom right corner of the class it goes
                      // to, 1px in, so it never moves the class's words
                      // (review round 15), never a pill across both classes.
                      <WalkBadgeFace
                        verdict="tight"
                        className="mk-walk-badge right-px bottom-px size-4"
                      />
                    ) : null}
                  </div>
                );
              })}
            {day === WORK_BLOCK.day ? (
              <div
                className={cn(
                  "stripes absolute flex flex-col overflow-hidden border border-hairline bg-panel px-1.5 py-1 text-muted",
                  RADIUS.block,
                )}
                style={{
                  top: y(WORK_BLOCK.start),
                  height: h(WORK_BLOCK.start, WORK_BLOCK.end),
                  left: 2,
                  right: 2,
                }}
              >
                <span className="truncate font-semibold text-2xs">
                  {WORK_BLOCK.label}
                </span>
                <span className="mk-block-line tnum truncate text-2xs">
                  {clockRange(WORK_BLOCK.start, WORK_BLOCK.end)}
                </span>
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}
