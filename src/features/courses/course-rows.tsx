import { cn } from "cn";
import { Bookmark, Plus } from "lucide-react";
import type { ReactNode } from "react";
import type { CatalogIndex } from "~/core/catalog";
import type {
  CourseCode,
  CourseColor,
  PlanCourse,
  Problem,
  TermId,
} from "~/core/schema";
import { sectionKey } from "~/core/schema";
import type { SeatsMap } from "~/core/seats";
import { WatchingMark } from "~/features/alerts/watching-mark";
import { useEasternLabel } from "~/hooks/use-eastern-label";
import { FittingLine, type LineForm } from "~/ui/fitting-line";
import { ListRow, ROW_COVER, ROW_REVEAL } from "~/ui/list-row";
import { WithTooltip } from "~/ui/tooltip";
import { openCourse } from "./actions";
import { CourseColorPicker } from "./color-picker";
import { CourseMenu, courseRowId, WithCourseMenu } from "./course-menu";
import { ProblemLine } from "./problem-line";
import { mostSevere, problemWords } from "./problem-words";
import { SeatMeter } from "./seat-meter";
import {
  instructorsLabel,
  instructorsShort,
  sectionTimes,
  sectionTimesWords,
} from "./section-words";

// The rows of the Courses panel. Every one starts with a 16px mark, so a
// course's dot, a bookmark, a block's stripes and the plus of "Add a course"
// stand in one column and the words beside them in another.

/** The 16px box every row's mark is centered in, a line of text tall. */
export function RowMark({ children }: { children: ReactNode }) {
  return (
    <span className="flex h-5 w-4 items-center justify-center text-muted">
      {children}
    </span>
  );
}

export function PlacedRow({
  entry,
  termId,
  index,
  seats,
  color,
  problems = [],
  readOnly,
  arrive,
}: {
  entry: PlanCourse;
  termId: TermId;
  index: CatalogIndex | undefined;
  seats: SeatsMap | null;
  color: CourseColor;
  problems?: readonly Problem[];
  readOnly: boolean;
  arrive: boolean;
}) {
  const outside = useEasternLabel();
  const { courseCode, sectionCode } = entry;
  // Placed rows always have both; the panel's filter guarantees it.
  if (sectionCode === null || entry.snapshot === null) return null;
  const key = sectionKey(courseCode, sectionCode);
  const title = index?.courses.get(courseCode)?.title;
  // The live section when the catalog has it; the plan's snapshot otherwise
  // (still loading, or cancelled: Problems says which).
  const section = index?.sections.get(key)?.section ?? entry.snapshot;
  const who = instructorsLabel(section);
  const times = sectionTimes(section);
  // "MWF 11–11:50am + F 12pm ET", said once, after the last of them.
  const zone =
    outside && section.meetings.some((m) => m.timed) ? "\u00a0ET" : "";
  // A full section's seat line already says so: only the rest is a problem
  // here. Each thing once: two walks of different lengths to the same class
  // are two problems, and Problems tells them apart.
  const said = problems
    .flatMap((p) => {
      const words = problemWords(p, courseCode);
      return words ? [{ words, severity: p.severity, kind: p.kind }] : [];
    })
    .filter((s, i, all) => all.findIndex((o) => o.words === s.words) === i);

  const line = (name: string | null): LineForm => ({
    words: [sectionCode, name, `${sectionTimesWords(times)}${zone}`].join(
      " · ",
    ),
    show: (
      <>
        <span className="ident">{sectionCode}</span>
        {name ? ` · ${name}` : null}
        <span className="tnum">
          {" · "}
          {times.first}
          {times.more.map((meeting) => (
            <span key={meeting.id}>
              {" + "}
              {/* A narrow row says when it starts, and the tooltip the
                  rest. */}
              <span className="@max-sm:hidden">{meeting.words}</span>
              <span className="@sm:hidden">{meeting.start}</span>
            </span>
          ))}
          {zone}
        </span>
      </>
    ),
  });

  const row = (
    <ListRow
      as="li"
      arrive={arrive}
      align="start"
      className="menu-open:bg-hover-weak"
      lead={
        <RowMark>
          <span className="relative z-10 flex">
            <CourseColorPicker
              courseCode={courseCode}
              color={color}
              readOnly={readOnly}
              // The row's ⋯ has Color, so the keyboard skips the dot.
              tabStop={false}
            />
          </span>
        </RowMark>
      }
    >
      <button
        type="button"
        onClick={() => openCourse(courseCode)}
        data-row-of={courseRowId(courseCode)}
        className={cn("@container block w-full text-left", ROW_COVER)}
        data-testid={`course-row-${courseCode}`}
      >
        <span
          className={cn(
            "flex items-baseline gap-2 text-sm",
            !readOnly && "pointer-fine:pr-7",
          )}
        >
          <span className="ident font-medium">{courseCode}</span>
          <WithTooltip label={title ?? ""} wordless disabled={!title}>
            {/* Above the row's cover, so the pointer reaches it; a click
                still opens the course. */}
            <span data-course-title="" className="relative z-10 truncate">
              {title}
            </span>
          </WithTooltip>
        </span>
        <WithTooltip
          label={`${sectionCode} · ${who} · ${sectionTimesWords(times)}${zone}`}
          wordless
        >
          {/* One line: the instructor's name gives way before the times,
              to a last name and then altogether, never cut mid-word. */}
          <span className="relative z-10 mt-0.5 block text-muted text-xs">
            <FittingLine
              forms={[who, instructorsShort(section), null].flatMap(
                (name, i) => (i > 0 && name === who ? [] : [line(name)]),
              )}
            />
          </span>
        </WithTooltip>
        <span className="mt-0.5 flex items-center gap-2">
          <SeatMeter seats={seats} sectionKey={key} line />
          <WatchingMark termId={termId} sectionKey={key} />
        </span>
        <RowProblems phrases={said} />
      </button>
      {/* In the corner, not a column of its own: the lines under the first
          keep the row's whole width. */}
      {readOnly ? null : (
        // Not on touch: a tap opens the course, which has these actions.
        <span
          className={cn(
            "absolute top-1.5 right-1 flex pointer-coarse:hidden",
            ROW_REVEAL,
          )}
        >
          <CourseMenu courseCode={courseCode} placed={{ sectionCode, color }} />
        </span>
      )}
    </ListRow>
  );
  if (readOnly) return row;
  return (
    <WithCourseMenu courseCode={courseCode} placed={{ sectionCode, color }}>
      {row}
    </WithCourseMenu>
  );
}

/** What's wrong with the course, on its row's last line; no line without. */
function RowProblems({
  phrases,
}: {
  phrases: Parameters<typeof ProblemLine>[0]["phrases"];
}) {
  const worst = mostSevere(phrases);
  if (!worst) return null;
  return (
    <span className="mt-0.5 block">
      <ProblemLine phrases={phrases} worst={worst} />
    </span>
  );
}

/** A course with no section yet: opening it is how one is picked. */
export function BookmarkRow({
  courseCode,
  index,
  readOnly,
  arrive,
}: {
  courseCode: CourseCode;
  index: CatalogIndex | undefined;
  readOnly: boolean;
  arrive: boolean;
}) {
  const course = index?.courses.get(courseCode);
  const row = (
    <ListRow
      as="li"
      arrive={arrive}
      density="compact"
      className="menu-open:bg-hover-weak"
      lead={
        <RowMark>
          <Bookmark className="size-3" fill="currentColor" aria-hidden />
        </RowMark>
      }
      menu={
        readOnly ? undefined : (
          // Not on touch: a tap opens the course, which lists its sections
          // and drops the bookmark.
          <span className="flex pointer-coarse:hidden">
            <CourseMenu courseCode={courseCode} placed={null} />
          </span>
        )
      }
    >
      <button
        type="button"
        onClick={() => openCourse(courseCode)}
        data-row-of={courseRowId(courseCode)}
        className={cn(
          "flex w-full items-baseline gap-2 text-left text-sm",
          ROW_COVER,
        )}
      >
        <span className="ident font-medium">{courseCode}</span>
        <WithTooltip
          label={course?.title ?? ""}
          wordless
          disabled={!course?.title}
        >
          <span className="relative z-10 truncate">{course?.title}</span>
        </WithTooltip>
      </button>
    </ListRow>
  );
  if (readOnly) return row;
  return (
    <WithCourseMenu courseCode={courseCode} placed={null}>
      {row}
    </WithCourseMenu>
  );
}

/** The last row of a list you add to: "Add a course", "Add a block". */
export function AddRow({
  onAdd,
  children,
}: {
  onAdd: () => void;
  children: ReactNode;
}) {
  return (
    <ListRow
      density="compact"
      className="text-muted hover:text-fg finger:min-h-11"
      lead={
        <span className="flex h-5 w-4 items-center justify-center">
          <Plus className="size-4" aria-hidden="true" />
        </span>
      }
    >
      <button
        type="button"
        data-add-row=""
        onClick={onAdd}
        className={cn("block w-full text-left text-sm", ROW_COVER)}
      >
        {children}
      </button>
    </ListRow>
  );
}
