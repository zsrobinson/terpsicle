import { cn } from "cn";
import { Bookmark, BookmarkCheck } from "lucide-react";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { PanelBody } from "~/components/panel";
import { groupSectionsByInstructor } from "~/core/catalog";
import {
  COURSE_PALETTE,
  colorForNewCourse,
  courseMeetings,
  planCourseMeetings,
} from "~/core/color";
import { type FitContext, sectionToAdd } from "~/core/fit";
import { OFFERING_YEARS } from "~/core/history/offering-pattern";
import type {
  Course,
  CourseCode,
  CourseColor,
  CourseDetailsTab,
  TermId,
} from "~/core/schema";
import type { SeatsMap } from "~/core/seats";
import { useAccount } from "~/features/auth/account-store";
import { dotStyle } from "~/features/calendar/tint";
import {
  bookmarkInstead,
  openCourse,
  removeCourse,
} from "~/features/courses/actions";
import { CourseColorPicker } from "~/features/courses/color-picker";
import { usePushAskCard } from "~/features/notifications/push-ask";
import { PushAskCard } from "~/features/notifications/push-ask-card";
import { useReadCourseNotifications } from "~/features/notifications/read-here";
import { switchSection, switchTerm } from "~/features/schedule/actions";
import { useDrillEntry } from "~/features/schedule/drill-entry";
import { deptOf, useCatalog } from "~/state/catalog-store";
import { useCourseDept, useInstructors } from "~/state/data-hooks";
import {
  type CurrentPlan,
  useActiveTerm,
  useChatTerm,
  useCoursesKnown,
  useCurrentPlan,
  useFitContext,
  useTermCatalog,
} from "~/state/hooks";
import { Button } from "~/ui/button";
import { RADIUS } from "~/ui/radius";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import { bookmarkCourse } from "./actions";
import { CourseDetails } from "./course-details";
import { UsuallyOffered, useCourseOffering } from "./offering";
import { hasReviews } from "./reviews";
import { SeatsFreshnessRow } from "./seats-freshness";
import { Sections } from "./sections";

// Schedule's course drill-in (`/schedule/course/$code`; docs/PRODUCT-MODEL.md
// §2.6): course details over the week, where every section is drawn as a
// ghost. What's Schedule's own: the plan's color for the course, its
// actions, and the sections. Opened the one way (`openCourse`), from
// anywhere in Schedule.

// Loaded only while Chat is on and only for Chat's term (the one in
// session): the scheduler's first load never carries it.
const CourseChatEntry = lazy(() =>
  import("~/features/chat/course-entry").then((m) => ({
    default: m.CourseChatEntry,
  })),
);

/** The course drill-in (`/schedule/course/$code`). */
export function ScheduleCourseDetails() {
  const entry = useDrillEntry("course");
  const { termId, term } = useActiveTerm();
  const catalog = useTermCatalog(termId);
  const current = useCurrentPlan();
  const course = catalog?.index.courses.get(entry.courseCode);
  // Its department first, ahead of the other ~200: no waiting on them.
  const dept = deptOf(entry.courseCode);
  useCourseDept(termId, dept);
  // A watch can start before the course has loaded (on the way back from
  // signing in): the drill-in holds its ask's place from the start.
  usePushAskCard("seat-watch");

  // A missing course is known to be missing once its department has loaded,
  // or when the term has no such department.
  const settled =
    catalog?.complete ||
    catalog?.depts[dept] === "ready" ||
    (catalog?.manifest &&
      !catalog.manifest.departments.some((d) => d.code === dept));
  // Which sections overlap turns on the schedule's other courses: waiting for
  // them, no row grows a line once it's drawn.
  const placed = useMemo(
    () =>
      (current?.plan.courses ?? [])
        .filter((c) => c.sectionCode !== null)
        .map((c) => c.courseCode),
    [current?.plan.courses],
  );
  const placedKnown = useCoursesKnown(termId, placed);
  if (!termId || !catalog || !placedKnown || (!course && !settled))
    return <DetailsSkeleton />;
  if (!course)
    return (
      <NotOffered
        code={entry.courseCode}
        termId={termId}
        termName={term?.name ?? "this term"}
      />
    );
  return (
    <Details
      key={course.code}
      course={course}
      termId={termId}
      current={current}
      jumpTo={entry.tab ?? null}
    />
  );
}

function Details({
  course,
  termId,
  current,
  jumpTo,
}: {
  course: Course;
  termId: TermId;
  current: CurrentPlan | null;
  /**
   * A remembered or linked drill's `tab`, which means "take me there":
   * grades scrolls to Grades, about opens the description, and instructors
   * opens the first instructor's reviews.
   */
  jumpTo: CourseDetailsTab | null;
}) {
  const catalog = useTermCatalog(termId);
  const terms = useCatalog((s) => s.terms);
  const fit = useFitContext();
  // Opening the course reads its seat openings (V2.md §6.7).
  useReadCourseNotifications(termId, course.code);
  const planetTerp = useInstructors(deptOf(course.code));
  const stale = useCatalog((s) => s.appStale);
  const seats = catalog?.seats?.seats ?? null;
  const offering = useCourseOffering(
    [course.code, ...course.crossListings],
    termId,
    true,
    terms,
  );
  const entry = current?.plan.courses.find((c) => c.courseCode === course.code);
  const inPlan = Boolean(entry);
  const readOnly = current?.readOnly ?? true;
  // The color it has, or the one adding it gives it, as its ghosts show
  // (`colorForNewCourse`, with the meetings its add passes).
  const color = current
    ? colorForNewCourse(
        course.code,
        courseMeetings(course),
        current.plan.courses.map(planCourseMeetings),
        current.colors,
      )
    : COURSE_PALETTE[0];
  const ptLoading =
    planetTerp.state === "loading" || planetTerp.state === "idle";
  const [openReviews, setOpenReviews] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const toggleReviews = useCallback((name: string) => {
    setOpenReviews((open) => {
      const next = new Set(open);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }, []);

  // A link to its instructors opens the first one's reviews, once they're in.
  const jumped = useRef(false);
  useEffect(() => {
    if (jumped.current || jumpTo !== "instructors" || ptLoading) return;
    jumped.current = true;
    const first = groupSectionsByInstructor(course)
      .flatMap((g) => g.instructors)
      .find((name) => hasReviews(planetTerp.data, name));
    if (first) setOpenReviews(new Set([first]));
  }, [jumpTo, ptLoading, course, planetTerp.data]);

  return (
    <CourseDetails
      course={course}
      offering={offering}
      planetTerp={planetTerp}
      seats={seats}
      stale={stale}
      jumpTo={jumpTo}
      onOpenCourse={openCourse}
      mark={
        <ColorMark
          course={course}
          color={color}
          editable={inPlan && !readOnly}
        />
      }
      action={
        readOnly || !current ? null : (
          <Actions
            course={course}
            current={current}
            termId={termId}
            fit={fit}
            seats={seats}
          />
        )
      }
      seatsFoot={<SeatsFreshnessRow termId={termId} course={course.code} />}
    >
      {({ jumpToGrades }) => (
        <>
          {/* After a watch starts here: notifications on this device? (V2 §6.7) */}
          <PushAskCard moment="seat-watch" className="mx-4 mt-3" />
          <Sections
            course={course}
            termId={termId}
            placedCode={entry?.sectionCode ?? null}
            inPlan={inPlan}
            planName={current?.plan.name ?? "your schedule"}
            readOnly={readOnly}
            fit={fit}
            seats={seats}
            planetTerp={planetTerp.data}
            ptLoading={ptLoading}
            openReviews={openReviews}
            onToggleReviews={toggleReviews}
            onJumpToGrades={jumpToGrades}
          />
        </>
      )}
    </CourseDetails>
  );
}

/** The plan's color for the course: a picker once it's in the plan. */
function ColorMark({
  course,
  color,
  editable,
}: {
  course: Course;
  color: CourseColor;
  editable: boolean;
}) {
  return editable ? (
    <CourseColorPicker courseCode={course.code} color={color} />
  ) : (
    // The picker's room (its 24px target, -6px each side: 12px), so the
    // code beside it never moves as the course goes in or out of the plan
    // (docs/RULES.md, R-C).
    <span
      aria-hidden="true"
      className="flex size-3 shrink-0 items-center justify-center"
      data-color-mark=""
    >
      <span className={cn("size-2", RADIUS.dot)} style={dotStyle(color)} />
    </span>
  );
}

/** Chat's way in, while Chat is on and this is Chat's term. */
function ChatWayIn({
  termId,
  courseCode,
  inPlan,
}: {
  termId: TermId;
  courseCode: CourseCode;
  inPlan: boolean;
}) {
  const chatTermId = useChatTerm();
  const chatOn =
    useAccount((s) => s.status !== "loading" && s.flags.chat !== "off") &&
    chatTermId === termId;
  if (!chatOn) return null;
  return (
    // Last in its row, so it moves nothing as its code comes in.
    <Suspense fallback={null}>
      <CourseChatEntry
        termId={termId}
        courseCode={courseCode}
        inPlan={inPlan}
      />
    </Suspense>
  );
}

/**
 * The course's actions, in one row: what changes the schedule first, its
 * bookmark beside it, then the course's chat. "Add to schedule" takes the
 * section you'd most likely pick (`sectionToAdd`); the rows below add any
 * other.
 */
function Actions({
  course,
  current,
  termId,
  fit,
  seats,
}: {
  course: Course;
  current: CurrentPlan;
  termId: TermId;
  fit: FitContext | null;
  seats: SeatsMap | null;
}) {
  const entry = current.plan.courses.find((c) => c.courseCode === course.code);
  const placed = entry?.sectionCode ?? null;
  const pick = placed ? null : sectionToAdd(fit, course, seats);
  return (
    <div className="mt-3 flex flex-wrap items-center gap-1">
      {placed ? (
        <>
          <WithTooltip label="You can undo this" shortcut="⌘Z">
            <Button
              variant="outline"
              size="sm"
              aria-label={`Remove from ${current.plan.name}`}
              onClick={() => removeCourse(course.code, "details")}
            >
              Remove
            </Button>
          </WithTooltip>
          <WithTooltip
            label={`Take ${placed} off the calendar and keep ${course.code} bookmarked`}
          >
            <Button
              variant="ghost"
              size="sm"
              onClick={() => bookmarkInstead(course.code, "details")}
            >
              <Bookmark aria-hidden="true" />
              Bookmark instead
            </Button>
          </WithTooltip>
        </>
      ) : (
        <>
          {pick ? (
            <WithTooltip label={`Adds ${pick.code}, which fits your schedule`}>
              <Button
                size="sm"
                haptic
                onClick={() => switchSection(course.code, pick.code, "list")}
              >
                Add to schedule
              </Button>
            </WithTooltip>
          ) : null}
          <WithTooltip
            label={
              entry
                ? "Remove the bookmark. You can undo this"
                : `Keep ${course.code} in Courses without picking a section`
            }
          >
            <Button
              variant={pick ? "ghost" : "outline"}
              size="sm"
              aria-pressed={entry !== undefined}
              onClick={() =>
                entry
                  ? removeCourse(course.code, "details")
                  : bookmarkCourse(course.code)
              }
            >
              {entry ? (
                <BookmarkCheck aria-hidden="true" />
              ) : (
                <Bookmark aria-hidden="true" />
              )}
              {entry ? "Bookmarked" : "Bookmark"}
            </Button>
          </WithTooltip>
        </>
      )}
      <ChatWayIn
        termId={termId}
        courseCode={course.code}
        inPlan={entry !== undefined}
      />
    </div>
  );
}

/** The panel's own shape while the course loads: its title block, its actions, its facts. */
function DetailsSkeleton() {
  return (
    <div className="px-4 pt-4" data-testid="details-loading">
      <Skeleton className="h-5 w-32" />
      <Skeleton className="mt-1 h-7 w-2/3" />
      <Skeleton className="mt-3 h-7 w-40" />
      <div className="mt-4">
        {["w-32", "w-28", "w-36"].map((width) => (
          <div
            key={width}
            className="grid h-7 grid-cols-[6rem_minmax(0,1fr)] items-center gap-x-2"
          >
            <Skeleton className="h-3 w-16" />
            <Skeleton className={cn("h-3", width)} />
          </div>
        ))}
      </div>
      <Skeleton className="mt-8 h-3 w-full" />
      <Skeleton className="mt-2 h-3 w-5/6" />
    </div>
  );
}

/**
 * A course the term doesn't have (opened from a link, or from Search's
 * greyed rows): what it is and when it's offered, and the term that has it
 * when Testudo lists one (the owner, 2026-10-05).
 */
function NotOffered({
  code,
  termId,
  termName,
}: {
  code: CourseCode;
  termId: TermId;
  termName: string;
}) {
  const terms = useCatalog((s) => s.terms);
  const offering = useCourseOffering([code], termId, false, terms);
  const next = offering?.listedNext ?? null;
  // No title and no term on record: most likely a mistyped code or an old
  // link, not a course that's resting. "Not enough history to tell" over a
  // row of empty squares would suggest it might come back.
  const unknown =
    offering !== null &&
    offering.title === null &&
    offering.summary.pattern.kind === "no-history";
  return (
    <PanelBody className="px-4 py-4">
      {offering?.title ? (
        <h2 className="emph-title mb-2 text-balance text-base leading-5">
          {offering.title}
        </h2>
      ) : null}
      <p className="text-sm">
        <span className="ident font-semibold">{code}</span> isn't offered in{" "}
        {termName}.
      </p>
      {unknown ? (
        <p className="mt-1 text-muted text-xs" data-testid="unknown-course">
          No term in the last {OFFERING_YEARS} years had it either. Check the
          code, or search for the course by its name.
        </p>
      ) : offering ? (
        <div className="mt-2 text-xs leading-4">
          <UsuallyOffered offering={offering} />
        </div>
      ) : null}
      {next ? (
        <WithTooltip label={`Switch to ${next.name}, which lists ${code}`}>
          <Button
            variant="outline"
            size="sm"
            className="mt-3"
            onClick={() => {
              switchTerm(next);
              openCourse(code);
            }}
          >
            Open {next.name}
          </Button>
        </WithTooltip>
      ) : null}
    </PanelBody>
  );
}
