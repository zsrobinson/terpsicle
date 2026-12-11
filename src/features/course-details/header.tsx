import { cn } from "cn";
import { type ReactNode, useId } from "react";
import type { Course, CourseCode } from "~/core/schema";
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";
import { AboutMore } from "./about";
import { genEdGroupWords, permissionWords } from "./words";

// The top of course details (UX review §3.4, rebuilt on the Rhea
// foundations; docs/PRODUCT-MODEL.md §2.6): who the course is, the
// product's one action for it, then the three facts most choices turn on,
// on one card (./facts), then the facts that could rule it out
// (prerequisite, restriction), and the description clamped to two lines.
// It reads no store: Schedule and Four-year each hand it what they have.

/**
 * A course as course details shows it: the term catalog's `Course` in
 * Schedule, and in Four-year the same when a term Testudo lists has it,
 * else the course index's entry, which has no description or sections.
 */
export type DetailsCourse = Pick<
  Course,
  | "code"
  | "title"
  | "credits"
  | "genEds"
  | "prerequisite"
  | "corequisite"
  | "restriction"
  | "crossListings"
> &
  Partial<
    Pick<
      Course,
      | "description"
      | "permission"
      | "otherNotes"
      | "gradingMethods"
      | "sections"
    >
  >;

export function creditWords(course: Pick<Course, "credits">): string {
  const { min, max } = course.credits;
  if (min === max) return `${min} credit${min === 1 ? "" : "s"}`;
  return `${min}–${max} credits`;
}

/**
 * The facts that could rule a course out, in Testudo's words: its
 * prerequisite, corequisite, restriction, permission, and a gen-ed with a
 * condition ("if taken with PHYS275").
 */
export function requirementFacts(
  course: DetailsCourse,
): [string, string | null][] {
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
export function genEdChips(course: Pick<Course, "genEds">): string[] {
  // PHYS171 is "DSNL or DSNS", never both.
  return course.genEds.map((g) => g.map((o) => o.code).join(" or "));
}

export function DetailsHeader({
  course,
  mark,
  action,
  aside,
  facts,
  aboutOpen,
  onAbout,
  onOpenCourse,
}: {
  course: DetailsCourse;
  /** Before the credits: Schedule's color dot (or its picker). */
  mark?: ReactNode;
  /** The product's one action for this course (§2.6, item 2). */
  action?: ReactNode;
  /** What else the product says about the course and you, under it. */
  aside?: ReactNode;
  /** The facts card (./facts). */
  facts: ReactNode;
  aboutOpen: boolean;
  onAbout: (open: boolean) => void;
  /** A cross-listed course, in the same product's details. */
  onOpenCourse: (code: CourseCode) => void;
}) {
  const genEds = genEdChips(course);
  const requirements = requirementFacts(course);
  // What "More about this course" acts on, so its tooltip never covers it
  // (~/ui/tooltip; review round 9): the clamped description, or all of it.
  const aboutId = useId();
  return (
    <header className="px-4 pt-4 pb-3">
      {/* The course's name, which the row you opened it from grows into
          (~/lib/view-transition). */}
      <div data-vt-course={course.code}>
        {/* No code here: the drill-in's header names it just above, and
            said twice it read as two things (review round 10). */}
        <div className="flex items-center gap-2">
          {mark}
          <span className="tnum text-xs text-muted">{creditWords(course)}</span>
          {genEds.map((code) => (
            <span
              key={code}
              className={cn(
                "bg-hover px-1.5 ident text-xs text-muted",
                RADIUS.control,
              )}
            >
              {code}
            </span>
          ))}
        </div>
        <h2 className="emph-title mt-1 text-balance text-lg leading-6">
          {course.title}
        </h2>
      </div>
      {action}
      {aside}
      {facts}
      <div className="mt-3 space-y-1.5 text-xs leading-4">
        {requirements.map(([label, text]) =>
          text ? (
            <Fact key={label} label={label}>
              {text}
            </Fact>
          ) : null,
        )}
        {aboutOpen ? (
          <div id={aboutId} className="pt-1" data-testid="about-course">
            <AboutMore course={course} onOpenCourse={onOpenCourse} />
          </div>
        ) : course.description ? (
          // The clamp is only visual: a click or tap on it opens the whole
          // description in place, as "More about this course" does. It's
          // out of the tab order because that button sits right under it,
          // and a screen reader already reads the full text.
          <WithTooltip label="Read it all">
            <button
              id={aboutId}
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
        <p>
          <WithTooltip
            label={
              aboutOpen ? "Show less" : "GenEds, cross-listings and grading"
            }
          >
            <button
              type="button"
              aria-expanded={aboutOpen}
              aria-controls={
                aboutOpen || course.description ? aboutId : undefined
              }
              onClick={() => onAbout(!aboutOpen)}
              // A thumb's height on a phone, its line's elsewhere.
              className="text-xs text-muted underline underline-offset-2 hover:text-fg max-md:min-h-11"
            >
              {aboutOpen ? "Less about this course" : "More about this course"}
            </button>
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
