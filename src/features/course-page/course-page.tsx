import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { BookmarkCheck, CalendarDays, Plus } from "lucide-react";
import { type CSSProperties, useCallback, useEffect, useState } from "react";
import { SectionHeader } from "~/components/panel";
import { groupSectionsByInstructor } from "~/core/catalog";
import { termLabel } from "~/core/catalog/terms";
import { gradesSourceWords } from "~/core/grades";
import { OFFERING_YEARS } from "~/core/history/offering-pattern";
import { courseOfferings } from "~/core/history/query";
import {
  type Course,
  type CourseCode,
  type PlanetTerpDept,
  type TermId,
  testudoCourseUrl,
} from "~/core/schema";
import type { CoursePageTab } from "~/core/schema/course-page-url";
import { AboutMore } from "~/features/course-details/about";
import { bookmarkCourse } from "~/features/course-details/actions";
import { CourseFacts } from "~/features/course-details/facts";
import { Grades } from "~/features/course-details/grades";
import {
  creditWords,
  Fact,
  genEdChips,
  requirementFacts,
} from "~/features/course-details/header";
import {
  UsuallyOffered,
  useCourseOffering,
} from "~/features/course-details/offering";
import { InstructorMeta } from "~/features/course-details/reviews";
import { ReviewsPreviewButton } from "~/features/course-details/reviews-preview";
import { Sections } from "~/features/course-details/sections";
import { PushAskCard } from "~/features/notifications/push-ask-card";
import { useBootstrap } from "~/features/schedule/boot";
import { SitePage } from "~/features/site/site-page";
import { clientConfig } from "~/lib/config";
import { deptOf, useCatalog } from "~/state/catalog-store";
import { useCourseDept, useInstructors } from "~/state/data-hooks";
import {
  type CurrentPlan,
  useActiveTerm,
  useCurrentPlan,
  useFitContext,
  useTermCatalog,
} from "~/state/hooks";
import { useOfferingHistory } from "~/state/offerings";
import { useUi } from "~/state/ui-store";
import { useWorkspace } from "~/state/workspace-store";
import { Button } from "~/ui/button";
import { CARD_SURFACE } from "~/ui/card";
import { ListRow } from "~/ui/list-row";
import { OutsideLink } from "~/ui/outside-link";
import { PageHeader } from "~/ui/page-header";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import { type View, ViewSwitch } from "~/ui/view-switch";

// A course's page (docs/decisions.md, "One page per course"; Round 5's 19C):
// every course has one, at Courses › CMSC131, opened from Home, Plan, Chat
// and search. The header says what it is and adds it to your plan; the
// facts card the three things most choices turn on; then four views of it,
// each its own URL. It reuses the scheduler's course details piece by piece,
// on the same plans and catalog (`useBootstrap`), so a section added here is
// in Schedule, and every number is the one the drill-in shows. Schedule
// keeps its drill-in, where hovering a section draws it on the calendar.

const VIEWS: readonly (View & { id: CoursePageTab })[] = [
  { id: "sections", label: "Sections", hint: "This term's sections" },
  {
    id: "instructors",
    label: "Instructors",
    hint: "Who teaches it now, and who taught it before",
  },
  { id: "grades", label: "Grades", hint: "Grades in this course" },
  {
    id: "about",
    label: "About",
    hint: "Requirements, the description and gen-eds",
  },
];

export function CoursePage({
  code,
  tab,
}: {
  code: CourseCode;
  tab: CoursePageTab;
}) {
  useBootstrap(clientConfig, useQueryClient());
  return (
    <SitePage layout="reading">
      <CourseBody code={code} tab={tab} />
    </SitePage>
  );
}

function CourseBody({ code, tab }: { code: CourseCode; tab: CoursePageTab }) {
  const { termId, term } = useActiveTerm();
  const catalog = useTermCatalog(termId);
  const current = useCurrentPlan();
  const dept = deptOf(code);
  // This course's department and the plan's: enough for its sections and
  // whether each fits, without the term's other ~200.
  usePageDepts(termId, dept, current);
  const course = catalog?.index.courses.get(code);
  const settled =
    catalog?.complete ||
    catalog?.depts[dept] === "ready" ||
    (catalog?.manifest &&
      !catalog.manifest.departments.some((d) => d.code === dept));
  if (!termId || !catalog || (!course && !settled)) return <PageSkeleton />;
  if (!course)
    return (
      <NotOffered
        code={code}
        termId={termId}
        termName={term?.name ?? "this term"}
      />
    );
  return (
    <Loaded
      key={course.code}
      course={course}
      termId={termId}
      termName={term?.name ?? null}
      current={current}
      tab={tab}
    />
  );
}

/** Loads the course's department, and the plan's for its fit, in the term. */
function usePageDepts(
  termId: TermId | null,
  dept: string,
  current: CurrentPlan | null,
) {
  useCourseDept(termId, dept);
  const ensureDepts = useCatalog((s) => s.ensureDepts);
  const client = useCatalog((s) => s.client);
  const key = current
    ? [...new Set(current.plan.courses.map((c) => deptOf(c.courseCode)))]
        .sort()
        .join(",")
    : "";
  useEffect(() => {
    if (client && termId && key) void ensureDepts(termId, key.split(","));
  }, [client, termId, key, ensureDepts]);
}

function Loaded({
  course,
  termId,
  termName,
  current,
  tab,
}: {
  course: Course;
  termId: TermId;
  termName: string | null;
  current: CurrentPlan | null;
  tab: CoursePageTab;
}) {
  const catalog = useTermCatalog(termId);
  const navigate = useNavigate();
  const fit = useFitContext();
  const planetTerp = useInstructors(deptOf(course.code));
  const stale = useCatalog((s) => s.appStale);
  const seats = catalog?.seats?.seats ?? null;
  const ptLoading =
    planetTerp.state === "loading" || planetTerp.state === "idle";
  const offering = useCourseOffering(
    [course.code, ...course.crossListings],
    termId,
    true,
  );
  const entry = current?.plan.courses.find((c) => c.courseCode === course.code);
  const readOnly = current?.readOnly ?? true;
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
  const views = VIEWS.map((v) => ({
    ...v,
    to: "/courses/$code" as const,
    params: { code: course.code },
    search: v.id === "sections" ? {} : { tab: v.id },
  }));

  return (
    // The reviews preview is as wide as it is in the sidebar.
    <div
      className="flex flex-col gap-4 pb-8"
      style={{ "--sidebar-width": "26rem" } as CSSProperties}
    >
      <PageHeader
        title={course.title}
        status={
          <>
            <span className="ident font-medium text-fg">{course.code}</span>
            <span>{creditWords(course)}</span>
            {termName ? <span>{termName}</span> : null}
            {genEdChips(course).map((g) => (
              <span key={g} className="ident rounded-md bg-hover px-1.5">
                {g}
              </span>
            ))}
          </>
        }
        actions={
          <AddToPlan
            course={course}
            termId={termId}
            current={current}
            inPlan={Boolean(entry)}
          />
        }
      />
      <CourseFacts
        course={course}
        termId={termId}
        offering={offering}
        planetTerp={planetTerp.data}
        ptLoading={ptLoading}
        seats={seats}
      />
      <ViewSwitch views={views} current={tab} label="Course views" />
      {tab === "sections" ? (
        <>
          <PushAskCard moment="seat-watch" />
          {/* Rows are inset 16px in their list, as in the sidebar: the list
              takes the page's gutter so their words line up with the page's. */}
          <div className="-mx-4">
            <Sections
              course={course}
              termId={termId}
              placedCode={entry?.sectionCode ?? null}
              inPlan={Boolean(entry)}
              planName={current?.plan.name ?? "your plan"}
              readOnly={readOnly}
              fit={fit}
              seats={seats}
              planetTerp={planetTerp.data}
              ptLoading={ptLoading}
              openReviews={openReviews}
              onToggleReviews={toggleReviews}
              level={2}
              onJumpToGrades={() =>
                void navigate({
                  to: "/courses/$code",
                  params: { code: course.code },
                  search: { tab: "grades" },
                })
              }
            />
          </div>
        </>
      ) : tab === "instructors" ? (
        <Instructors
          course={course}
          termId={termId}
          planetTerp={planetTerp.data}
          ptLoading={ptLoading}
          openReviews={openReviews}
          onToggleReviews={toggleReviews}
        />
      ) : tab === "grades" ? (
        <section aria-label="Grades" data-testid="grades">
          <p className="emph-meta mb-3">
            {gradesSourceWords(planetTerp.source?.gradesThrough ?? null)}
          </p>
          <Grades
            course={course}
            planetTerp={planetTerp.data}
            loading={ptLoading}
            failed={planetTerp.state === "error"}
            onRetry={planetTerp.retry}
            stale={stale}
          />
        </section>
      ) : (
        <About
          course={course}
          termId={termId}
          onOpenCourse={(code) =>
            void navigate({ to: "/courses/$code", params: { code } })
          }
        />
      )}
    </div>
  );
}

/**
 * The header's one action: "Add to Plan A", which keeps the course in the
 * plan without a section (Schedule's Bookmark), then Schedule, where its
 * sections go on the calendar. A first visit has no plan yet: "Add to
 * plan" makes the empty Plan A Schedule would, then adds to it (Undo takes
 * the course back out). A shared plan open is read-only: Schedule only.
 */
function AddToPlan({
  course,
  termId,
  current,
  inPlan,
}: {
  course: Course;
  termId: TermId;
  current: CurrentPlan | null;
  inPlan: boolean;
}) {
  const restored = useUi((s) => s.restored);
  const inSchedule = (
    <WithTooltip label={`${course.code} in Schedule, with its sections`}>
      <Button
        variant={inPlan || current?.readOnly || !restored ? "default" : "ghost"}
        size="sm"
        render={
          <Link to="/schedule/course/$code" params={{ code: course.code }} />
        }
      >
        <CalendarDays aria-hidden="true" />
        Open in Schedule
      </Button>
    </WithTooltip>
  );
  if (current?.readOnly) return inSchedule;
  if (!current) {
    // Until this browser's plans are read, "no plan" may not be true.
    if (!restored) return inSchedule;
    return (
      <div className="flex flex-wrap items-center gap-2">
        <WithTooltip
          label={`Keep ${course.code} in a new plan and pick a section later`}
        >
          <Button
            size="sm"
            onClick={() => {
              useWorkspace.getState().ensurePlan(termId);
              bookmarkCourse(course.code);
            }}
          >
            <Plus aria-hidden="true" />
            Add to plan
          </Button>
        </WithTooltip>
        {inSchedule}
      </div>
    );
  }
  const name = current.plan.name;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {inPlan ? (
        <span className="emph-meta flex items-center gap-1">
          <BookmarkCheck size={14} aria-hidden="true" />
          In {name}
        </span>
      ) : (
        <WithTooltip
          label={`Keep ${course.code} in ${name} and pick a section later`}
        >
          <Button size="sm" onClick={() => bookmarkCourse(course.code)}>
            <Plus aria-hidden="true" />
            Add to {name}
          </Button>
        </WithTooltip>
      )}
      {inSchedule}
    </div>
  );
}

/**
 * Who teaches it this term, each with their rating, GPA in this course and
 * reviews; then who taught it in the terms before, newest first, from the
 * instructor history.
 */
function Instructors({
  course,
  termId,
  planetTerp,
  ptLoading,
  openReviews,
  onToggleReviews,
}: {
  course: Course;
  termId: TermId;
  planetTerp: PlanetTerpDept | null;
  ptLoading: boolean;
  openReviews: ReadonlySet<string>;
  onToggleReviews: (name: string) => void;
}) {
  const now = [
    ...new Set(groupSectionsByInstructor(course).flatMap((g) => g.instructors)),
  ];
  const history = useOfferingHistory([deptOf(course.code)]);
  const before = courseOfferings(
    history?.depts.get(deptOf(course.code)),
    course.code,
  ).filter((o) => o.termId < termId);
  return (
    // The labels and rows keep their own 16px inset, as in a panel.
    <div className="-mx-4 flex flex-col gap-6" data-testid="course-instructors">
      <section aria-label="Teaching now">
        <SectionHeader title="Teaching now" count={`${now.length}`} level={2} />
        <ul>
          {now.map((name) => (
            <ListRow
              key={name || "tba"}
              as="li"
              secondary={
                <InstructorMeta
                  name={name}
                  course={course}
                  planetTerp={planetTerp}
                />
              }
              trail={
                name ? (
                  <ReviewsPreviewButton
                    name={name}
                    course={course}
                    planetTerp={planetTerp}
                    loading={ptLoading}
                    open={openReviews.has(name)}
                    onOpenChange={() => onToggleReviews(name)}
                  />
                ) : null
              }
            >
              {name || "Instructor TBA"}
            </ListRow>
          ))}
        </ul>
      </section>
      <section aria-label="Taught before">
        <SectionHeader title="Taught before" level={2} />
        {history === null ? (
          <div className="flex flex-col gap-2 px-4 pt-3">
            <Skeleton className="h-3 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        ) : before.length === 0 ? (
          <p className="px-4 pt-3 text-muted text-sm">
            No earlier term in the last {OFFERING_YEARS} years has it on record.
          </p>
        ) : (
          <dl className="grid grid-cols-[7rem_1fr] gap-x-4 gap-y-2 px-4 pt-3 text-sm">
            {before.slice(0, 12).map((o) => (
              <div key={o.termId} className="contents">
                <dt className="tnum text-muted">{termLabel(o.termId)}</dt>
                <dd className="min-w-0">
                  {o.instructors.length > 0
                    ? o.instructors.join(", ")
                    : "Instructor not recorded"}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </section>
    </div>
  );
}

/** What could rule it out, what it is, and the source, whole. */
function About({
  course,
  termId,
  onOpenCourse,
}: {
  course: Course;
  termId: TermId;
  /** A cross-listed or related course's own page. */
  onOpenCourse: (code: CourseCode) => void;
}) {
  const facts = requirementFacts(course).filter(
    (f): f is [string, string] => f[1] !== null,
  );
  return (
    <section
      aria-label="About"
      className="flex flex-col gap-4 text-sm leading-5"
      data-testid="about-course"
    >
      {facts.length > 0 ? (
        <div className={`${CARD_SURFACE} flex flex-col gap-2 px-4 py-3`}>
          {facts.map(([label, text]) => (
            <Fact key={label} label={label}>
              {text}
            </Fact>
          ))}
        </div>
      ) : null}
      {course.description ? <p>{course.description}</p> : null}
      <AboutMore course={course} onOpenCourse={onOpenCourse} />
      <WithTooltip
        label={`${course.code} in Testudo's Schedule of Classes, in a new tab`}
      >
        <OutsideLink
          href={testudoCourseUrl(termId, course.code)}
          className="w-fit text-muted underline underline-offset-2 hover:text-fg"
        >
          On Testudo
        </OutsideLink>
      </WithTooltip>
    </section>
  );
}

function PageSkeleton() {
  return (
    <div className="flex flex-col gap-3" data-testid="course-page-loading">
      <Skeleton className="h-5 w-2/3" />
      <Skeleton className="h-3 w-40" />
      <Skeleton className="mt-2 h-20 w-full rounded-3xl" />
      <Skeleton className="h-3 w-full" />
      <Skeleton className="h-3 w-5/6" />
    </div>
  );
}

/**
 * A course the term doesn't have: what it is and when it's offered, and the
 * term that has it when Testudo lists one.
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
  const offering = useCourseOffering([code], termId, false);
  const next = offering?.listedNext ?? null;
  const unknown =
    offering !== null &&
    offering.title === null &&
    offering.summary.pattern.kind === "no-history";
  return (
    <div className="flex flex-col gap-2">
      <PageHeader
        title={offering?.title ?? code}
        status={<span className="ident">{code}</span>}
      />
      <p className="text-sm">
        <span className="ident font-semibold">{code}</span> isn't offered in{" "}
        {termName}.
      </p>
      {unknown ? (
        <p className="text-muted text-sm" data-testid="unknown-course">
          No term in the last {OFFERING_YEARS} years had it either. Check the
          code, or search for the course by its name.
        </p>
      ) : offering ? (
        <div className="text-sm">
          <UsuallyOffered offering={offering} />
        </div>
      ) : null}
      {next ? (
        <WithTooltip label={`Show ${code} in ${next.name}`}>
          <Button
            variant="outline"
            size="sm"
            className="w-fit"
            onClick={() => useUi.getState().setLastTermId(next.id)}
          >
            Open {next.name}
          </Button>
        </WithTooltip>
      ) : null}
    </div>
  );
}
