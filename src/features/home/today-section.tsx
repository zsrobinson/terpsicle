import { cn } from "cn";
import { Fragment } from "react";
import { EasternMark } from "~/components/eastern-mark";
import { WalkWords } from "~/components/walk-words";
import { termLabel } from "~/core/catalog/terms";
import {
  type ClassDay,
  classesOn,
  classPlaceWords,
  isUnderWay,
  laterDayWords,
  nextClassDay,
  startsInWords,
  type TodayClass,
  type TodayWalk,
  termStartNote,
  walkWords,
} from "~/core/home";
import type {
  AcademicCalendar,
  CourseCode,
  CourseColor,
  Plan,
  TermId,
} from "~/core/schema";
import { formatTime, formatTimeRange, spokenTimeRange } from "~/core/time";
import { type CampusMap, EMPTY_CAMPUS } from "~/core/travel";
import { VERDICT_ICON } from "~/features/calendar/walk-face";
import { meetingKindWords } from "~/features/course-details/words";
import { Badge } from "~/ui/badge";
import { FittingLine } from "~/ui/fitting-line";
import { ListRow } from "~/ui/list-row";
import type { HomeLocal } from "./local";
import {
  HOME_ROW,
  HOME_ROW_TARGET,
  HomeCourseLink,
  HomeList,
  HomeNote,
  HomeSection,
} from "./section";
import { type HomeClock, usePlanCatalog } from "./use-home";

// "Today" (docs/PRODUCT-MODEL.md §3, "/home"): the day's classes in the
// main plan of the term in session (Now), a row each, the next one tagged,
// and between two buildings, the walk, as Schedule works it out. The
// ones that are over stay, quieter, so the day reads whole; once they're
// all over (or on a day without classes), the next day with classes
// follows. From the plan's own snapshots, so it shows at once, offline
// too: the walks fill in when the campus map loads, and the courses'
// titles when the term's catalog does, each inside a row already drawn.

type Colors = Readonly<Record<CourseCode, CourseColor>>;

/** A course's title, once the catalog says it. */
type Titles = (code: CourseCode) => string | null;

export function TodaySection({
  clock,
  plan,
  termId,
  calendars,
  campus,
  travel,
  signedIn,
  colors,
}: {
  clock: HomeClock;
  /** Today's term's main plan. */
  plan: Plan | null;
  /**
   * Today's term (`todayTerm`): the one in session, else the next to
   * start; the card names it and its link opens it. Null with neither.
   */
  termId: TermId | null;
  calendars: readonly AcademicCalendar[];
  campus: CampusMap | null;
  travel: HomeLocal["travel"];
  /** Signed in, plans sync: "on this device" would undersell them. */
  signedIn: boolean;
  colors: Colors;
}) {
  const { catalog } = usePlanCatalog(plan);
  const titles: Titles = (code) =>
    catalog?.index.courses.get(code)?.title ?? null;
  return (
    <HomeSection
      product="schedule"
      title="Today"
      to="/schedule"
      search={
        termId
          ? { term: termId, ...(plan ? { planId: plan.id } : {}) }
          : undefined
      }
      tooltip={
        plan
          ? `Open ${plan.name} in Schedule`
          : termId
            ? `Plan your ${termLabel(termId)} classes`
            : "Plan your classes"
      }
    >
      <TodayBody
        clock={clock}
        plan={plan}
        termId={termId}
        calendar={calendars.find((c) => c.termId === termId) ?? null}
        campus={campus}
        travel={travel}
        signedIn={signedIn}
        colors={colors}
        titles={titles}
      />
    </HomeSection>
  );
}

function TodayBody({
  clock,
  plan,
  termId,
  calendar,
  campus,
  travel,
  signedIn,
  colors,
  titles,
}: {
  clock: HomeClock;
  plan: Plan | null;
  termId: TermId | null;
  calendar: AcademicCalendar | null;
  campus: CampusMap | null;
  travel: HomeLocal["travel"];
  signedIn: boolean;
  colors: Colors;
  titles: Titles;
}) {
  // The status line above says it's between semesters.
  if (termId === null) return <HomeNote>No classes today.</HomeNote>;
  if (plan === null)
    return (
      <HomeNote>
        No schedule for {termLabel(termId)}{" "}
        {signedIn ? "yet" : "on this device"}. Add your classes in Schedule to
        see them here.
      </HomeNote>
    );
  // Between terms Today is about the next one: no class meets before its
  // first day, and without its calendar no day is known to have them.
  const waiting = termStartNote(termId, calendar, clock.today);
  const map = campus ?? EMPTY_CAMPUS;
  const day: ClassDay = waiting
    ? { kind: "none" }
    : classesOn(plan, clock.today, calendar, travel, map);
  const over =
    day.kind === "classes" && day.classes.every((c) => c.end <= clock.minutes);
  if (day.kind === "classes" && !over)
    return (
      <ClassList
        label="Today's classes"
        classes={day.classes}
        statusOf={(c, i, all) => statusAt(c, i, all, clock)}
        termId={plan.termId}
        colors={colors}
        titles={titles}
      />
    );

  const note =
    waiting ??
    (day.kind === "break"
      ? `No classes today: ${day.name}.`
      : day.kind === "none"
        ? "No classes today."
        : "That's all for today. Your classes are done.");
  const later =
    waiting && calendar?.status !== "published"
      ? null
      : nextClassDay(plan, clock.today, calendar, travel, map);
  return (
    <>
      <HomeNote>{note}</HomeNote>
      {later ? (
        <div className="flex flex-col">
          <h3 className="emph-heading text-sm">
            {laterDayWords(later.date, clock.today)}
          </h3>
          <ClassList
            label={`${laterDayWords(later.date, clock.today)}'s classes`}
            classes={later.classes}
            statusOf={() => "later"}
            termId={plan.termId}
            colors={colors}
            titles={titles}
          />
        </div>
      ) : null}
    </>
  );
}

/** Where a class stands at this minute. */
type Status =
  | "over"
  | "now"
  | { next: string | null }
  /** On a later day. */
  | "later"
  /** Later today, after the next one. */
  | "today";

function statusAt(
  c: TodayClass,
  i: number,
  all: readonly TodayClass[],
  clock: HomeClock,
): Status {
  if (isUnderWay(c, clock.minutes)) return "now";
  if (c.end <= clock.minutes) return "over";
  const nextIndex = all.findIndex((x) => x.start > clock.minutes);
  return i === nextIndex
    ? { next: startsInWords(c.start, clock.minutes) }
    : "today";
}

/**
 * The day's classes, a row each, every one of the day (it never runs past
 * a day: a day has a few). A walk sits between two classes in different
 * buildings, until the later one starts.
 */
function ClassList({
  label,
  classes,
  statusOf,
  termId,
  colors,
  titles,
}: {
  label: string;
  classes: readonly TodayClass[];
  statusOf: (c: TodayClass, i: number, all: readonly TodayClass[]) => Status;
  termId: TermId;
  colors: Colors;
  titles: Titles;
}) {
  return (
    // Undivided: a walk sits between the two classes it joins, and
    // hairlines on either side of it read as three things, not one day.
    <HomeList label={label} divided={false}>
      {classes.map((c, i) => {
        const status = statusOf(c, i, classes);
        const walkFirst =
          c.walk !== null &&
          i > 0 &&
          (status === "today" ||
            status === "later" ||
            typeof status === "object");
        return (
          <Fragment key={`${c.sectionKey}:${c.start}`}>
            {walkFirst && c.walk ? (
              <ListRow
                as="li"
                density="compact"
                // A fact between two classes: muted, one line, at its
                // place's size like every row on the page.
                className="text-muted"
                lead={<WalkIcon verdict={c.walk.verdict} />}
              >
                <FittingLine
                  forms={walkWords(c.walk).map((words) => ({
                    words,
                    show: (
                      // biome-ignore lint/style/noNonNullAssertion: a class with a walk, checked above
                      <WalkWords verdict={c.walk!.verdict} words={words} />
                    ),
                  }))}
                />
              </ListRow>
            ) : null}
            <ClassRow
              c={c}
              status={status}
              termId={termId}
              color={colors[c.courseCode] ?? null}
              title={titles(c.courseCode)}
            />
          </Fragment>
        );
      })}
    </HomeList>
  );
}

/** A walk's icon, as the week and Problems draw it, in its verdict's tone. */
function WalkIcon({ verdict }: { verdict: TodayWalk["verdict"] }) {
  const Icon = VERDICT_ICON[verdict];
  return (
    <span className="flex h-6 w-16 items-center justify-end">
      <Icon
        size={14}
        aria-hidden="true"
        className={cn(
          verdict === "tight" && "text-warn",
          verdict === "insufficient" && "text-error",
        )}
      />
    </span>
  );
}

function ClassRow({
  c,
  status,
  termId,
  color,
  title,
}: {
  c: TodayClass;
  status: Status;
  termId: TermId;
  color: CourseColor | null;
  title: string | null;
}) {
  const place = classPlaceWords(c);
  const kind = meetingKindWords(c.kind);
  const soon = status === "now" || typeof status === "object";
  return (
    <ListRow
      as="li"
      align="start"
      className={cn(HOME_ROW, "relative")}
      {...HOME_ROW_TARGET}
      data-class-status={typeof status === "object" ? "next" : status}
      lead={
        <span
          className={cn(
            // The main line's 24px, so the time sits on its baseline.
            "tnum block w-16 text-sm leading-6",
            soon ? "font-semibold text-fg" : "text-muted",
          )}
        >
          {formatTime(c.start)}
        </span>
      }
      secondary={
        <span className="block text-pretty">
          <span className="tnum">
            <span aria-hidden="true">{formatTimeRange(c.start, c.end)}</span>
            <span className="sr-only">{spokenTimeRange(c.start, c.end)}</span>
            <EasternMark />
          </span>
          {place ? (
            <>
              {" · "}
              <span className="ident">{place}</span>
            </>
          ) : null}
          {` · ${kind.long}`}
        </span>
      }
      // On a phone the tag sits on the code's line, so the title under it
      // has the row's whole width.
      trail={
        <span className="max-md:hidden">
          <StatusTag status={status} />
        </span>
      }
    >
      <span className="float-right ml-2 md:hidden">
        <StatusTag status={status} />
      </span>
      <HomeCourseLink
        code={c.courseCode}
        termId={termId}
        title={title}
        color={color}
        muted={status === "over"}
      />
    </ListRow>
  );
}

/**
 * "Now", "Next · in 40 min" or "Done": the one word a glance needs. Now and
 * Next are the kit's badge: Next its soft fill, Now outlined in ink.
 */
function StatusTag({ status }: { status: Status }) {
  if (status === "over") return <span className="text-muted">Done</span>;
  if (status === "now")
    return <Badge className="border-fg bg-transparent text-fg">Now</Badge>;
  if (typeof status === "object")
    return (
      <Badge className="text-fg">
        {status.next ? `Next · ${status.next}` : "Next"}
      </Badge>
    );
  return null;
}
