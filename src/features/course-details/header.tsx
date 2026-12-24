import { cn } from "cn";
import type { ReactNode } from "react";
import { useDrillTitle } from "~/components/workbench/drill-title";
import type { Course } from "~/core/schema";
import { OutsideLink } from "~/ui/outside-link";
import { Description, LabelledText } from "./description";
import { descriptionParts, permissionWords } from "./words";

// The top of course details, the same in Schedule and Plan: which course it
// is, the product's actions for it, the facts most choices turn on
// (./facts), what could rule it out, and the description. It reads no store:
// each product hands it what it has.

/**
 * A course as course details shows it: the term catalog's `Course` in
 * Schedule, and in Plan the same when a term Testudo lists has it, else the
 * course index's entry, which has no description or sections.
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

/** What could rule a course out, and its other notes, in Testudo's words. */
export function requirements(
  course: DetailsCourse,
): { label: string; text: string }[] {
  const named: [string, string | null | undefined][] = [
    ["Prerequisite", course.prerequisite],
    ["Corequisite", course.corequisite],
    ["Restriction", course.restriction],
    [
      "Permission",
      course.permission ? permissionWords(course.permission) : null,
    ],
  ];
  return [
    ...named.flatMap(([label, text]) => (text ? [{ label, text }] : [])),
    ...(course.otherNotes ?? []),
  ];
}

export function DetailsHeader({
  course,
  mark,
  action,
  aside,
  facts,
  testudoUrl,
  aboutOpen,
  onAbout,
}: {
  course: DetailsCourse;
  /** Before the code: Schedule's color dot (or its picker). */
  mark?: ReactNode;
  /** The product's actions for this course, in one row. */
  action?: ReactNode;
  /** What else the product says about the course and you, under them. */
  aside?: ReactNode;
  facts: ReactNode;
  /** The course on Testudo, in the term these details are from. */
  testudoUrl?: string;
  aboutOpen: boolean;
  onAbout: (open: boolean) => void;
}) {
  const notes = requirements(course);
  const about = descriptionParts(course.description);
  const titleRef = useDrillTitle(course.code, course.title);
  return (
    <header className="px-4 pt-4 pb-2">
      <div ref={titleRef}>
        <div className="flex items-center gap-2 text-sm">
          {mark}
          <span className="ident font-medium">{course.code}</span>
          <span className="tnum text-muted text-xs">{creditWords(course)}</span>
        </div>
        <h2 className="emph-title mt-1 text-balance text-xl">{course.title}</h2>
      </div>
      {action}
      {aside}
      {facts}
      {notes.length > 0 ? (
        <dl className="mt-4 space-y-3">
          {notes.map(({ label, text }) => (
            <LabelledText key={`${label} ${text}`} label={label}>
              {text}
            </LabelledText>
          ))}
        </dl>
      ) : null}
      {about.text ? (
        <div className="mt-4">
          <Description
            text={about.text}
            open={aboutOpen}
            onOpenChange={onAbout}
          />
        </div>
      ) : null}
      {about.more && testudoUrl ? (
        <OutsideLink
          href={testudoUrl}
          className={cn(
            "text-muted text-xs underline underline-offset-2 hover:text-fg max-md:min-h-11",
            about.text ? "mt-1" : "mt-4",
          )}
        >
          More on Testudo
        </OutsideLink>
      ) : null}
    </header>
  );
}
