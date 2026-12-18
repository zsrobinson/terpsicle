import { cn } from "cn";
import {
  Bell,
  Bookmark,
  CircleX,
  type LucideIcon,
  Plus,
  TriangleAlert,
} from "lucide-react";
import type { ReactNode } from "react";
import type { CatalogIndex } from "~/core/catalog";
import { type FitContext, sectionToAdd } from "~/core/fit";
import type {
  CourseCode,
  CourseColor,
  PlanCourse,
  Problem,
  SectionKey,
  TermId,
} from "~/core/schema";
import { sectionKey } from "~/core/schema";
import type { SeatsMap } from "~/core/seats";
import { useSeatWatch } from "~/features/alerts/seat-watches";
import { switchSection } from "~/features/schedule/actions";
import { TONE_TEXT } from "~/lib/emphasis";
import { buttonVariants } from "~/ui/button";
import { ListRow, ROW_REVEAL } from "~/ui/list-row";
import { WithTooltip } from "~/ui/tooltip";
import { openCourse } from "./actions";
import { CourseColorPicker } from "./color-picker";
import { CourseMenu, WithCourseMenu } from "./course-menu";
import { ProblemLine } from "./problem-line";
import { mostSevere, problemWords, severityTone } from "./problem-words";
import { SeatMeter } from "./seat-meter";
import {
  instructorsLabel,
  sectionTimes,
  sectionTimesWords,
} from "./section-words";

// The rows of the Courses panel. Every one starts with a 16px mark, so a
// course's dot, a bookmark, a block's stripes and the plus of "Add a course"
// stand in one column and the words beside them in another.

/** A row's button covers the row, so a click lands wherever its fill shows. */
export const ROW_COVER = "after:absolute after:inset-0";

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
  // A full section's seat line already says so: only the rest is a problem
  // here.
  const said = problems.flatMap((p) => {
    const words = problemWords(p, courseCode);
    return words ? [{ words, severity: p.severity }] : [];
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
            />
          </span>
        </RowMark>
      }
    >
      <button
        type="button"
        onClick={() => openCourse(courseCode)}
        className={cn("@container block w-full text-left", ROW_COVER)}
        data-testid={`course-row-${courseCode}`}
        // Grows into course details' header (~/lib/view-transition).
        data-vt-course={courseCode}
      >
        <span
          className={cn(
            "flex items-baseline gap-2 text-sm",
            !readOnly && "pr-7",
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
          label={`${sectionCode} · ${who} · ${sectionTimesWords(times)}`}
          wordless
        >
          {/* One line: the instructor's name gives way before the times. */}
          <span className="relative z-10 mt-0.5 flex overflow-hidden whitespace-pre text-muted text-xs">
            <span className="ident shrink-0">{sectionCode}</span>
            <span className="shrink-0"> · </span>
            <span data-course-who="" className="min-w-0 truncate">
              {who}
            </span>
            <span className="tnum shrink-0">
              {" · "}
              {times.first}
              {times.more.map(({ kind, when }) => (
                <span key={when}>
                  {" + "}
                  {kind ? (
                    <span className="@max-sm:hidden">{kind} </span>
                  ) : null}
                  {when}
                </span>
              ))}
            </span>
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
        <span
          className={cn(
            "absolute top-1.5 right-1 flex max-md:top-0.5",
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
  const Icon: LucideIcon = worst === "error" ? CircleX : TriangleAlert;
  return (
    <span className="mt-0.5 flex items-center gap-1">
      <Icon
        aria-hidden="true"
        className={cn("size-3 shrink-0", TONE_TEXT[severityTone(worst)])}
      />
      <span className="min-w-0 flex-1">
        <ProblemLine phrases={phrases} worst={worst} checking={false} />
      </span>
    </span>
  );
}

/** A filled bell after the seats while the section's watch is on. */
function WatchingMark({
  termId,
  sectionKey: key,
}: {
  termId: TermId;
  sectionKey: SectionKey;
}) {
  const watch = useSeatWatch(termId, key);
  if (watch.kind !== "watching") return null;
  return (
    <WithTooltip label="Watching for a seat">
      <span
        className="relative z-10 shrink-0 text-muted"
        data-testid={`watching-${key}`}
      >
        <Bell className="size-3" fill="currentColor" aria-hidden />
        <span className="sr-only">Watching</span>
      </span>
    </WithTooltip>
  );
}

export function BookmarkRow({
  courseCode,
  index,
  seats,
  fit,
  readOnly,
  arrive,
}: {
  courseCode: CourseCode;
  index: CatalogIndex | undefined;
  seats: SeatsMap | null;
  fit: FitContext | null;
  readOnly: boolean;
  arrive: boolean;
}) {
  const course = index?.courses.get(courseCode);
  const add =
    course && fit && !readOnly ? sectionToAdd(fit, course, seats) : null;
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
          <>
            {add ? (
              <WithTooltip label={`Add ${add.code}, which fits`} side="left">
                <button
                  type="button"
                  aria-label={`Add ${courseCode} to schedule`}
                  onClick={() => switchSection(courseCode, add.code, "list")}
                  className={cn(
                    buttonVariants({ variant: "ghost", size: "icon-xs" }),
                    "relative z-10 text-muted",
                  )}
                >
                  <Plus className="size-4" aria-hidden />
                </button>
              </WithTooltip>
            ) : null}
            <CourseMenu courseCode={courseCode} placed={null} />
          </>
        )
      }
    >
      <button
        type="button"
        onClick={() => openCourse(courseCode)}
        className={cn(
          "flex w-full items-baseline gap-2 text-left text-sm",
          ROW_COVER,
        )}
        data-vt-course={courseCode}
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
      className="text-muted hover:text-fg max-md:min-h-11"
      lead={
        <span className="flex h-5 w-4 items-center justify-center">
          <Plus className="size-4" aria-hidden="true" />
        </span>
      }
    >
      <button
        type="button"
        onClick={onAdd}
        className={cn("block w-full text-left text-sm", ROW_COVER)}
      >
        {children}
      </button>
    </ListRow>
  );
}
