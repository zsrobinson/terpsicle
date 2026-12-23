import { cn } from "cn";
import { Fragment } from "react";
import { EasternMark } from "~/components/eastern-mark";
import { WalkWords } from "~/components/walk-words";
import {
  classPlaceWords,
  type HomeLead,
  isUnderWay,
  laterDayWords,
  startsInWords,
  type TodayClass,
  type TodayWalk,
  walkWords,
} from "~/core/home";
import type { CourseCode, CourseColor, Plan, TermId } from "~/core/schema";
import { formatTime, spokenTimeRange } from "~/core/time";
import { VERDICT_ICON } from "~/features/calendar/walk-face";
import { meetingKindWords } from "~/features/course-details/words";
import { useEasternLabel } from "~/hooks/use-eastern-label";
import { Badge } from "~/ui/badge";
import { FittingLine } from "~/ui/fitting-line";
import { ListRow } from "~/ui/list-row";
import {
  HOME_ROW,
  HOME_ROW_TARGET,
  HomeCourseLink,
  HomeList,
  HomeNote,
  HomeSection,
} from "./section";
import { type HomeClock, usePlanCatalog } from "./use-home";

// The day your schedule leads with (docs/PRODUCT-MODEL.md §3, "/home"):
// today's classes while any are left, a row each, the next one tagged, and
// between two buildings, the walk, as Schedule works it out. The ones that
// are over stay, quieter, so the day reads whole; once they're all over (or
// on a day without classes), the next day with some takes its place, under
// its own name, and the line under the date says how today stands. From the
// plan's own snapshots, so it shows at once, offline too: the walks fill in
// when the campus map loads, and the courses' titles when the term's catalog
// does, each inside a row already drawn.

type Colors = Readonly<Record<CourseCode, CourseColor>>;

/** A course's title, once the catalog says it. */
type Titles = (code: CourseCode) => string | null;

export function TodaySection({
  clock,
  lead,
  plan,
  colors,
}: {
  clock: HomeClock;
  lead: Extract<HomeLead, { kind: "today" | "later" | "none" }>;
  /** The main plan of the term in session. */
  plan: Plan;
  colors: Colors;
}) {
  const { catalog } = usePlanCatalog(plan);
  const titles: Titles = (code) =>
    catalog?.index.courses.get(code)?.title ?? null;
  const day =
    lead.kind === "later" ? laterDayWords(lead.date, clock.today) : "Today";
  return (
    <HomeSection
      product="schedule"
      title={day}
      to="/schedule"
      search={{ term: plan.termId, planId: plan.id }}
      tooltip={`Open ${plan.name} in Schedule`}
    >
      {lead.kind === "none" ? (
        <HomeNote>Nothing meets in the next two weeks.</HomeNote>
      ) : (
        <ClassList
          label={lead.kind === "later" ? `${day}'s classes` : "Today's classes"}
          classes={lead.classes}
          statusOf={
            lead.kind === "later"
              ? undefined
              : (c, i, all) => statusAt(c, i, all, clock)
          }
          termId={plan.termId}
          colors={colors}
          titles={titles}
        />
      )}
    </HomeSection>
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
export function ClassList({
  label,
  classes,
  statusOf = () => "later",
  termId,
  colors,
  titles,
}: {
  label: string;
  classes: readonly TodayClass[];
  /** Where each stands; left out on another day, where none has begun. */
  statusOf?: (c: TodayClass, i: number, all: readonly TodayClass[]) => Status;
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
                // A fact between two classes: one muted line, a fact's size.
                size="panel"
                className="text-muted text-sm"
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

/** The times' column, as wide as "10:50am", and "ET" where it's said. */
function useTimeWidth(): string {
  return useEasternLabel() ? "w-20" : "w-16";
}

/** A walk's icon, as the week and Problems draw it, in its verdict's tone. */
function WalkIcon({ verdict }: { verdict: TodayWalk["verdict"] }) {
  const Icon = VERDICT_ICON[verdict];
  return (
    <span className={cn("flex h-5 items-center justify-end", useTimeWidth())}>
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
  const timeWidth = useTimeWidth();
  const soon = status === "now" || typeof status === "object";
  return (
    <ListRow
      as="li"
      align="start"
      className={cn(HOME_ROW, "relative")}
      {...HOME_ROW_TARGET}
      data-class-status={typeof status === "object" ? "next" : status}
      lead={
        // When it starts, on the main line, and ends, on the facts' line.
        <span className={cn("tnum block text-sm", timeWidth)}>
          <span aria-hidden="true">
            <span
              className={cn(
                "block leading-6",
                soon && "font-semibold",
                status === "over" ? "text-muted" : "text-fg",
              )}
            >
              {formatTime(c.start)}
            </span>
            <span className="block text-muted">
              {formatTime(c.end)}
              <EasternMark />
            </span>
          </span>
          <span className="sr-only">
            {spokenTimeRange(c.start, c.end)}
            <EasternMark />
          </span>
        </span>
      }
      secondary={
        <span className="block text-pretty">
          {place ? (
            <>
              <span className="ident">{place}</span>
              {" · "}
            </>
          ) : null}
          {kind.long}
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
  if (status === "over")
    return <span className="text-muted text-sm">Done</span>;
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
