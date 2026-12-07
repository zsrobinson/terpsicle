import { Link } from "@tanstack/react-router";
import { Bookmark, BookmarkCheck, Trash2 } from "lucide-react";
import { lazy, type ReactNode, Suspense } from "react";
import {
  type Course,
  type CourseColor,
  type PlanetTerpDept,
  type TermId,
  testudoCourseUrl,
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
import { type CurrentPlan, useChatTerm } from "~/state/hooks";
import { Button } from "~/ui/button";
import { OutsideLink } from "~/ui/outside-link";
import { WithTooltip } from "~/ui/tooltip";
import { AboutMore } from "./about";
import { bookmarkCourse } from "./actions";
import { CourseFacts } from "./facts";
import { useCourseOffering } from "./offering";
import { genEdGroupWords, permissionWords } from "./words";

// The top of course details (UX review §3.4, rebuilt on the Rhea
// foundations): who the course is and what you can do with it, then the
// three facts most choices turn on, on one card (./facts), then the facts
// that could rule it out (prerequisite, restriction), and the description
// clamped to two lines.

// Chat's way in (V2.md §8.2), loaded only while Chat is on and only for
// Chat's term (the one in session): the scheduler's first load never
// carries it.
const CourseChatEntry = lazy(() =>
  import("~/features/chat/course-entry").then((m) => ({
    default: m.CourseChatEntry,
  })),
);

export function creditWords(course: Course): string {
  const { min, max } = course.credits;
  if (min === max) return `${min} credit${min === 1 ? "" : "s"}`;
  return `${min}–${max} credits`;
}

/**
 * The facts that could rule a course out, in Testudo's words: its
 * prerequisite, corequisite, restriction, permission, and a gen-ed with a
 * condition ("if taken with PHYS275").
 */
export function requirementFacts(course: Course): [string, string | null][] {
  const conditional = course.genEds.some((g) => g.some((o) => o.condition));
  return [
    ["Prerequisite", course.prerequisite],
    ["Corequisite", course.corequisite],
    ["Restriction", course.restriction],
    [
      "Permission",
      course.permission ? permissionWords(course.permission) : null,
    ],
    [
      "Gen-eds",
      conditional ? course.genEds.map(genEdGroupWords).join(", ") : null,
    ],
  ];
}

/** A course's gen-eds, one chip per group, as Testudo joins them. */
export function genEdChips(course: Course): string[] {
  // PHYS171 is "DSNL or DSNS", never both.
  return course.genEds.map((g) => g.map((o) => o.code).join(" or "));
}

export function DetailsHeader({
  course,
  termId,
  current,
  color,
  inPlan,
  readOnly,
  aboutOpen,
  onAbout,
  planetTerp,
  ptLoading,
  seats,
}: {
  course: Course;
  termId: TermId;
  current: CurrentPlan | null;
  color: CourseColor;
  inPlan: boolean;
  readOnly: boolean;
  aboutOpen: boolean;
  onAbout: (open: boolean) => void;
  planetTerp: PlanetTerpDept | null;
  ptLoading: boolean;
  seats: SeatsMap | null;
}) {
  const chatTermId = useChatTerm();
  const offering = useCourseOffering(
    [course.code, ...course.crossListings],
    termId,
    true,
  );
  const chatOn =
    useAccount((s) => s.flags.chat !== "off") && chatTermId === termId;
  const genEds = genEdChips(course);
  const facts = requirementFacts(course);
  return (
    <header className="px-4 pt-4 pb-3">
      {/* The course's name, which the row you opened it from grows into
          (~/lib/view-transition). */}
      <div data-vt-course={course.code}>
        <div className="flex items-center gap-2">
          {inPlan && !readOnly ? (
            <CourseColorPicker courseCode={course.code} color={color} />
          ) : (
            <span
              aria-hidden="true"
              className="size-2 shrink-0 rounded-full"
              style={dotStyle(color)}
            />
          )}
          <span className="ident font-semibold text-sm">{course.code}</span>
          <span className="tnum text-xs text-muted">{creditWords(course)}</span>
          {genEds.map((code) => (
            <span
              key={code}
              className="rounded-md bg-hover px-1.5 ident text-xs text-muted"
            >
              {code}
            </span>
          ))}
        </div>
        <h2 className="emph-title mt-1 text-balance text-lg leading-6">
          {course.title}
        </h2>
      </div>
      {readOnly || !current ? null : (
        <Actions course={course} current={current} />
      )}
      {chatOn ? (
        <div className="mt-2">
          <Suspense fallback={null}>
            <CourseChatEntry
              termId={termId}
              courseCode={course.code}
              inPlan={inPlan}
            />
          </Suspense>
        </div>
      ) : null}
      <CourseFacts
        course={course}
        termId={termId}
        offering={offering}
        planetTerp={planetTerp}
        ptLoading={ptLoading}
        seats={seats}
      />
      <div className="mt-3 space-y-1.5 text-xs leading-4">
        {facts.map(([label, text]) =>
          text ? (
            <Fact key={label} label={label}>
              {text}
            </Fact>
          ) : null,
        )}
        {aboutOpen ? (
          <div className="pt-1" data-testid="about-course">
            <AboutMore course={course} onOpenCourse={openCourse} />
          </div>
        ) : course.description ? (
          // The clamp is only visual: a click or tap on it opens the whole
          // description in place, as "More about this course" does. It's
          // out of the tab order because that button sits right under it,
          // and a screen reader already reads the full text.
          <WithTooltip label="Read it all">
            <button
              type="button"
              tabIndex={-1}
              aria-expanded={false}
              onClick={() => onAbout(true)}
              className="block w-full cursor-pointer text-left text-muted hover:text-fg"
            >
              <span className="line-clamp-2">{course.description}</span>
            </button>
          </WithTooltip>
        ) : null}
        <p className="flex flex-wrap items-center gap-x-3">
          <WithTooltip
            label={
              aboutOpen
                ? "Show less"
                : "The whole description, GenEds, cross-listings and grading"
            }
          >
            <button
              type="button"
              aria-expanded={aboutOpen}
              onClick={() => onAbout(!aboutOpen)}
              // A thumb's height on a phone, its line's elsewhere.
              className="text-xs text-muted underline underline-offset-2 hover:text-fg max-md:min-h-11"
            >
              {aboutOpen ? "Less about this course" : "More about this course"}
            </button>
          </WithTooltip>
          <WithTooltip
            label={`${course.code}'s own page: sections, instructors, grades and more`}
          >
            <Link
              to="/courses/$code"
              params={{ code: course.code }}
              className="inline-flex items-center text-xs text-muted underline underline-offset-2 hover:text-fg max-md:min-h-11"
            >
              Course page
            </Link>
          </WithTooltip>
          {/* The source, one click away: everything here is Testudo's. */}
          <WithTooltip
            label={`${course.code} in Testudo's Schedule of Classes, in a new tab`}
          >
            <OutsideLink
              href={testudoCourseUrl(termId, course.code)}
              className="text-xs text-muted underline underline-offset-2 hover:text-fg max-md:min-h-11"
            >
              On Testudo
            </OutsideLink>
          </WithTooltip>
        </p>
      </div>
    </header>
  );
}

/**
 * "Prerequisite  Minimum grade of C- in …", whole: whether you can register
 * at all can turn on its last words ("…or must be in Engineering:
 * Computer"), so it's never cut short.
 */
export function Fact({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <p>
      <span className="font-medium text-fg">{label}</span>{" "}
      <span className="text-muted">{children}</span>
    </p>
  );
}

/**
 * Course-level actions (SPEC §3.4). You add a section, not a course: that's
 * each row's button. The header bookmarks a course you're weighing, and
 * takes it back out.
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
      <WithTooltip
        label={`Remove ${course.code} from ${name}. You can undo this`}
        shortcut="⌘Z"
      >
        {/* "Remove" on screen, so it and "Bookmark instead" share a line
            in the sidebar; the plan is in its name and tooltip. */}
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
