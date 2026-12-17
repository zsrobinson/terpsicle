import { cn } from "cn";
import { Bookmark, BookmarkCheck, Trash2 } from "lucide-react";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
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
import { OFFERING_YEARS } from "~/core/history/offering-pattern";
import type {
  Course,
  CourseCode,
  CourseColor,
  CourseDetailsTab,
  TermId,
} from "~/core/schema";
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
import { switchTerm } from "~/features/schedule/actions";
import { useDrillEntry } from "~/features/schedule/drill-entry";
import { deptOf, useCatalog } from "~/state/catalog-store";
import { useCourseDept, useInstructors } from "~/state/data-hooks";
import {
  type CurrentPlan,
  useActiveTerm,
  useChatTerm,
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
// Bookmark, Chat's way in, and the sections grouped by instructor, each
// row with its add control. Opened the one way (`openCourse`), from
// anywhere in Schedule.

// Chat's way in (V2.md §8.2), loaded only while Chat is on and only for
// Chat's term (the one in session): the scheduler's first load never
// carries it.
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
  if (!termId || !catalog || (!course && !settled)) return <DetailsSkeleton />;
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
   * A remembered or linked drill's `tab`, which now means "take me there":
   * grades scrolls to Grades, about opens "More about this course", and
   * instructors opens the first instructor's reviews.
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
      termId={termId}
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
          <Actions course={course} current={current} />
        )
      }
      aside={
        <ChatWayIn termId={termId} courseCode={course.code} inPlan={inPlan} />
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
  const known = useAccount((s) => s.status !== "loading");
  const chatOn =
    useAccount((s) => s.flags.chat !== "off") && chatTermId === termId;
  // Its room from the first paint, as a skeleton of its button while the
  // account says whether Chat is on and its code comes in: it arrived
  // 0.5s after the rest and pushed the facts and sections down 36px
  // (docs/RULES.md, L2; review round 10).
  const pending = <Skeleton className={cn("h-7 w-44", RADIUS.control)} />;
  if (!known && chatTermId === termId)
    return <div className="mt-2">{pending}</div>;
  if (!chatOn) return null;
  return (
    <div className="mt-2">
      <Suspense fallback={pending}>
        <CourseChatEntry
          termId={termId}
          courseCode={courseCode}
          inPlan={inPlan}
        />
      </Suspense>
    </div>
  );
}

/**
 * Course-level actions (SPEC §3.4). You add a section, not a course: that's
 * each row's button, so nothing here is filled. The header bookmarks a
 * course you're weighing, and takes it back out.
 */
function Actions({
  course,
  current,
}: {
  course: Course;
  current: CurrentPlan;
}) {
  const entry = current.plan.courses.find((c) => c.courseCode === course.code);
  const name = current.plan.name;

  if (!entry)
    return (
      <div className="mt-3 flex flex-wrap gap-2">
        <WithTooltip
          label={`Keep ${course.code} in Courses without picking a section`}
        >
          <Button
            variant="outline"
            size="sm"
            onClick={() => bookmarkCourse(course.code)}
          >
            <Bookmark aria-hidden="true" />
            Bookmark
          </Button>
        </WithTooltip>
      </div>
    );
  if (!entry.sectionCode)
    return (
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <WithTooltip
          label="Remove the bookmark. You can undo this"
          shortcut="⌘Z"
        >
          <Button
            variant="outline"
            size="sm"
            aria-pressed="true"
            onClick={() => removeCourse(course.code, "details")}
          >
            <BookmarkCheck aria-hidden="true" />
            Bookmarked
          </Button>
        </WithTooltip>
        <span className="text-xs text-muted">Pick a section below</span>
      </div>
    );
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      {/* One short line, whatever the plan's name: above the button, a
          longer one lay over the course's color (docs/RULES.md, K3). */}
      <WithTooltip label="You can undo this" shortcut="⌘Z">
        {/* "Remove" on screen, so it and "Bookmark instead" share a line
            in the sidebar; the plan is in its name. */}
        <Button
          variant="outline"
          size="sm"
          aria-label={`Remove from ${name}`}
          onClick={() => removeCourse(course.code, "details")}
        >
          <Trash2 aria-hidden="true" />
          Remove
        </Button>
      </WithTooltip>
      <WithTooltip
        label={`Take ${entry.sectionCode} off the calendar and keep ${course.code} bookmarked`}
      >
        <Button
          variant="outline"
          size="sm"
          onClick={() => bookmarkInstead(course.code, "details")}
        >
          <Bookmark aria-hidden="true" />
          Bookmark instead
        </Button>
      </WithTooltip>
    </div>
  );
}

function DetailsSkeleton() {
  return (
    <div
      className="flex flex-col gap-2 px-4 py-4"
      data-testid="details-loading"
    >
      <Skeleton className="h-3 w-24" />
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="mt-4 h-3 w-full" />
      <Skeleton className="h-3 w-5/6" />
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
