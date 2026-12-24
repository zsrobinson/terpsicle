import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronDown, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { IntegrationLabel } from "~/components/brand/integration-label";
import { MessageText } from "~/components/message-text";
import { SectionHeader } from "~/components/panel";
import { termLabel } from "~/core/catalog/terms";
import { displayTitle } from "~/core/four-year/display-title";
import {
  firstSemesterMeetingPrereqs,
  orHigherCodes,
  unmetPrereqGroups,
} from "~/core/four-year/prereqs";
import {
  compareFourYearTerms,
  fourYearTermLabel,
} from "~/core/four-year/terms";
import { resolvesWildcard } from "~/core/four-year/wildcards";
import { OFFERING_YEARS } from "~/core/history/offering-pattern";
import { courseOfferings } from "~/core/history/query";
import { courseSlug } from "~/core/reviews/slugs";
import {
  type Course,
  type CourseCode,
  planetTerpCourseUrl,
} from "~/core/schema";
import type { CourseIndexEntry } from "~/core/schema/course-index";
import type { FourYearCourseEntry, FourYearDoc } from "~/core/schema/four-year";
import { testudoCourseUrl } from "~/core/schema/keys";
import type { Grade } from "~/core/schema/transcript";
import { CourseDetails } from "~/features/course-details/course-details";
import { SeatsFreshnessRow } from "~/features/course-details/seats-freshness";
import { crossLinkClicked } from "~/lib/cross-link";
import {
  useOfferingHistory,
  useOfferingHistoryStatus,
} from "~/state/offerings";
import { Button } from "~/ui/button";
import { OutsideLink } from "~/ui/outside-link";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import { addCourse, entryName, pickForPlaceholder, setGrade } from "./actions";
import { CourseDetailsForm } from "./course-details-form";
import { usePlanCourseFacts } from "./course-facts";
import { useIndexEntry } from "./data";
import { useReviewsOn } from "./entry-choices";
import {
  CountsAsGenEdFields,
  CreditsField,
  OrderButtons,
  TermField,
} from "./entry-controls";
import { GradePicker, preloadGradeSheet } from "./grade-picker";
import { CLOSE_DRILL, useModel, usePlanNav } from "./model";
import { showAdded } from "./workbench-store";

// A course, open in Plan's sidebar (`/plan/course/CMSC351`; docs/
// PRODUCT-MODEL.md §2.6): the same course details as Schedule's drill-in
// (~/features/course-details), with Four-year's one action (Add to the
// semester you're planning, or Pick for a placeholder), where the course
// sits in your plan with its grade above it all, and who taught it in place
// of Schedule's sections. The route puts one Back over it (./course-drill.tsx).
// A code Testudo doesn't list keeps the plain panel, with its course info
// form.

/**
 * A course's unmet prerequisite groups in words, as Problems says them:
 * "CMSC351 and CMSC330", "CMSC216 or MATH141, and CMSC250", "MATH115 or
 * higher".
 */
function groupWords(
  groups: readonly (readonly string[])[],
  orHigher: ReadonlySet<string>,
): string {
  const words = groups.map((g) =>
    g.map((c) => (orHigher.has(c) ? `${c} or higher` : c)).join(" or "),
  );
  if (groups.some((g) => g.length > 1)) return words.join(", and ");
  if (words.length <= 2) return words.join(" and ");
  return `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

/**
 * The panel's one action: Add, or, for a course you've taken or are taking,
 * another copy to take it again. One still ahead of you has none: "In your
 * plan" moves it.
 */
function canAdd(
  placed: readonly FourYearCourseEntry[],
  statusOf: (term: FourYearCourseEntry["term"]) => string,
): boolean {
  return placed.every((e) => statusOf(e.term) !== "planned");
}

/** "Add to Fall 2026", "Take again in Fall 2026". */
function addWords(again: boolean, term: FourYearCourseEntry["term"]) {
  const name = fourYearTermLabel(term);
  return again ? `Take again in ${name}` : `Add to ${name}`;
}

/**
 * Whether the semester you're planning comes before what the course needs,
 * from your plan: what it still needs there, and the first semester that
 * has it all (null when nothing in the plan does). Null when it doesn't.
 */
function useTooEarly(
  code: CourseCode,
): { unmet: CourseCode[][]; first: FourYearCourseEntry["term"] | null } | null {
  const { doc, target, lookup } = useModel();
  if (target === "before") return null;
  const entry: FourYearCourseEntry = {
    kind: "course",
    id: "course-details-preview",
    term: target,
    code,
    credits: null,
    genEdChoices: {},
    source: "typed",
    transcript: null,
  };
  const unmet = unmetPrereqGroups(doc, entry, lookup);
  if (unmet.length === 0) return null;
  const first = firstSemesterMeetingPrereqs(doc, entry, lookup);
  if (first !== null && compareFourYearTerms(first, target) <= 0) return null;
  return { unmet, first };
}

function AddButton({ code, again }: { code: CourseCode; again: boolean }) {
  const { doc, target } = useModel();
  return (
    // Filled while it's the panel's one action; a course you've taken
    // already mostly wants its grade.
    <Button
      variant={again ? "outline" : "default"}
      onClick={() => showAdded(addCourse(doc, code, target, "search"))}
    >
      <Plus aria-hidden="true" />
      {addWords(again, target)}
    </Button>
  );
}

/**
 * Under Add: that the semester you're planning comes before what the course
 * needs, and the first one that doesn't. Information, like every
 * prerequisite (V3 §2.8): Add still does what it says.
 */
function TooEarly({ code, again }: { code: CourseCode; again: boolean }) {
  const { doc, target, lookup } = useModel();
  const early = useTooEarly(code);
  if (early === null) return null;
  const { unmet, first } = early;
  const needs = groupWords(
    unmet,
    orHigherCodes(lookup.courses.get(code)?.prerequisite ?? null),
  );
  return (
    <p className="emph-secondary flex flex-wrap items-center gap-x-2 text-xs">
      <span>
        {first === null
          ? `Not in your plan yet: ${needs}.`
          : `${fourYearTermLabel(target)} is before ${needs} in your plan.`}
      </span>
      {first === null ? null : (
        <button
          type="button"
          onClick={() => showAdded(addCourse(doc, code, first, "search"))}
          className="inline-flex items-center font-medium text-fg underline underline-offset-2 max-md:min-h-11"
        >
          {addWords(again, first)}
        </button>
      )}
    </p>
  );
}

/**
 * A placed course's grade, as plan data like the rest (docs/decisions.md,
 * "Grades are plan data"): picked here or on the course's row, with Undo.
 * A grade on a planned semester is an expected grade, and counts toward the
 * projected GPA only.
 */
function GradeField({
  doc,
  entry,
  label,
}: {
  doc: FourYearDoc;
  entry: FourYearCourseEntry;
  label: string;
}) {
  const grade: Grade | null = doc.grades[entry.id] ?? null;
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <WithTooltip label={grade ? `Change ${label}` : `Add ${label}`}>
        <Button
          ref={button}
          type="button"
          variant="outline"
          size="sm"
          aria-label={label}
          aria-haspopup="dialog"
          aria-expanded={open}
          onPointerDown={preloadGradeSheet}
          onClick={() => setOpen(!open)}
          className="justify-between max-md:min-h-11"
        >
          <span data-private="">{grade ?? "No grade"}</span>
          <ChevronDown aria-hidden="true" className="text-muted" />
        </Button>
      </WithTooltip>
      <GradePicker
        course={entry.code}
        grade={grade}
        open={open}
        onOpenChange={setOpen}
        onPick={(next) => setGrade(doc, entry, next)}
        anchor={button}
        focusBack={() => button.current}
      />
    </>
  );
}

/**
 * The course's reviews, where the row's ⋯ has them: our Reviews while its
 * pages are on, else PlanetTerp, which a listed course's details already
 * link to (`WaysOut`), so there it's nothing.
 */
function ReviewsLink({
  code,
  listed,
  className,
}: {
  code: CourseCode;
  listed: boolean;
  className?: string;
}) {
  const ours = useReviewsOn();
  const link =
    "inline-flex min-h-6 items-center gap-1 font-medium text-fg text-sm underline underline-offset-2 max-md:min-h-11";
  if (!ours && listed) return null;
  return (
    <p className={className}>
      {ours ? (
        <WithTooltip label={`${code}'s grades and reviews`}>
          <Link
            to="/reviews/$slug"
            params={{ slug: courseSlug(code) }}
            onClick={() => crossLinkClicked("plan", "reviews")}
            className={link}
          >
            <IntegrationLabel product="reviews" />
          </Link>
        </WithTooltip>
      ) : (
        <WithTooltip
          label={`${code}'s reviews and grades on PlanetTerp, in a new tab`}
        >
          <OutsideLink href={planetTerpCourseUrl(code)} className={link}>
            <IntegrationLabel product="reviews">
              Reviews on PlanetTerp
            </IntegrationLabel>
          </OutsideLink>
        </WithTooltip>
      )}
    </p>
  );
}

/** A course open in Plan's sidebar. */
export function CoursePanel({ code }: { code: CourseCode }) {
  const course = useIndexEntry(code);
  if (course === undefined) return <PanelSkeleton code={code} />;
  if (course === null) return <UnlistedCourse code={code} />;
  return <ListedCourse key={course.code} course={course} />;
}

/** The course's entries in the plan, the placeholder it may fill, and its notes. */
function usePlaced(code: CourseCode) {
  const { doc, problems } = useModel();
  const nav = usePlanNav();
  const placed = doc.entries.filter(
    (e): e is FourYearCourseEntry => e.kind === "course" && e.code === code,
  );
  const placeholder = nav.search.wildcard
    ? doc.entries.find((e) => e.id === nav.search.wildcard)
    : undefined;
  const mine = problems.filter((p) =>
    p.subjects.some(
      (s) => s.kind === "entry" && placed.some((e) => e.id === s.entryId),
    ),
  );
  return {
    placed,
    resolving: placeholder?.kind === "wildcard" ? placeholder : null,
    mine,
  };
}

function ListedCourse({ course }: { course: CourseIndexEntry }) {
  const { target, statusOf } = useModel();
  const nav = usePlanNav();
  const client = useQueryClient();
  const { placed, resolving, mine } = usePlaced(course.code);
  // Its own semester where it's planned, else the one Add puts it in.
  const facts = usePlanCourseFacts(
    course,
    placed.find((e) => statusOf(e.term) === "planned")?.term ?? target,
  );
  // Drawn once its facts and who taught it are in (or failed, or a moment
  // has passed): drawn as they came, each would push what's below it.
  const history = useOfferingHistory([course.code.slice(0, 4)]);
  const historyStatus = useOfferingHistoryStatus(course.code.slice(0, 4));
  const ready = useReadyOrLate(facts.settled && history !== null);
  // Drawn after the wait, what hadn't come waits behind one line, and
  // shows only when asked: what arrives may not move what's below it; a
  // press may (docs/RULES.md §1).
  const drawn = useRef<{
    late: Record<LatePart, boolean>;
    course: CourseIndexEntry | Course;
  } | null>(null);
  if (ready && drawn.current === null)
    drawn.current = {
      late: {
        facts: !facts.settled,
        history: history === null,
        grades: facts.planetTerp.state === "loading",
      },
      course: facts.termCourse ?? course,
    };
  const [shown, setShown] = useState<ReadonlySet<LatePart>>(new Set());
  const held = (part: LatePart) =>
    (drawn.current?.late[part] ?? false) && !shown.has(part);
  const show = (part: LatePart) => setShown((was) => new Set([...was, part]));
  const code = course.code;
  const again = placed.length > 0;

  const action = resolving ? (
    <div className="mt-3">
      <WithTooltip label={`Put ${code} in place of ${entryName(resolving)}`}>
        <Button
          onClick={() => {
            void pickForPlaceholder(resolving.id, code, client);
            nav.go({ wildcard: undefined, ...CLOSE_DRILL });
          }}
          disabled={!resolvesWildcard(resolving.wildcard, course)}
        >
          Use for {entryName(resolving)}
        </Button>
      </WithTooltip>
    </div>
  ) : canAdd(placed, statusOf) && !placed.some((e) => e.term === target) ? (
    <div className="mt-3 space-y-2">
      <AddButton code={code} again={again} />
      <TooEarly code={code} again={again} />
    </div>
  ) : null;

  if (!ready) return <PanelSkeleton code={code} />;
  return (
    <CourseDetails
      // While its facts wait behind their line, the course as it was drawn
      // (a description arriving would push everything down).
      course={
        held("facts")
          ? (drawn.current?.course ?? course)
          : (facts.termCourse ?? course)
      }
      offering={facts.offering}
      planetTerp={facts.planetTerp}
      seats={facts.seats}
      seatsTerm={facts.term ? termLabel(facts.term.id) : undefined}
      strip
      onOpenCourse={(next) =>
        nav.go({ course: next, credit: undefined }, { drill: true })
      }
      // Right under its name: where it sits in your plan, then Add.
      aside={
        <>
          <InYourPlan code={code} placed={placed} mine={mine} />
          {action}
        </>
      }
      // Schedule's foot, words and times alike: "Seats as of Sep 24" and,
      // while details may be behind, "Check Testudo".
      seatsFoot={
        facts.term ? (
          <SeatsFreshnessRow
            termId={facts.term.id}
            course={code}
            asOf={facts.seatsAsOf}
          />
        ) : null
      }
      testudoUrl={
        facts.term ? testudoCourseUrl(facts.term.id, code) : undefined
      }
      wrapFacts={(card) =>
        held("facts") ? (
          <div className="mt-3">
            <LateLine
              title="When it runs, GPA and seats"
              state={facts.settled ? "ready" : "loading"}
              onShow={() => show("facts")}
            />
          </div>
        ) : (
          card
        )
      }
      wrapGrades={(grades) =>
        held("grades") ? (
          <LateLine
            title="Grades"
            state={
              facts.planetTerp.state === "error"
                ? "failed"
                : facts.planetTerp.state === "loading"
                  ? "loading"
                  : "ready"
            }
            onShow={() => show("grades")}
            onRetry={facts.planetTerp.retry}
          />
        ) : (
          grades
        )
      }
    >
      {() =>
        held("history") ? (
          <LateLine
            title="Who taught it"
            state={
              history !== null
                ? "ready"
                : historyStatus.failed
                  ? "failed"
                  : "loading"
            }
            onShow={() => show("history")}
            onRetry={historyStatus.retry}
          />
        ) : (
          <>
            <WhoTaughtIt course={course} />
            <ReviewsLink code={code} listed className="px-4 pb-4" />
          </>
        )
      }
    </CourseDetails>
  );
}

/**
 * Where the course sits in your plan, its grade there, what you can pick for
 * it (credits, what it counts as), and what to know:
 * a section of the panel, full width inside the name's 16px inset.
 */
function InYourPlan({
  code,
  placed,
  mine,
}: {
  code: CourseCode;
  placed: readonly FourYearCourseEntry[];
  mine: ReturnType<typeof usePlaced>["mine"];
}) {
  const { doc } = useModel();
  if (placed.length === 0) return null;
  return (
    <section aria-label="In your plan" className="-mx-4">
      <SectionHeader title="In your plan" />
      <div className="space-y-2 px-4 pb-3">
        <ul className="space-y-1">
          {placed.map((e) => (
            <li key={e.id} className="space-y-2">
              <div className="flex flex-wrap items-center gap-x-1">
                <TermField entry={e} />
                <OrderButtons entry={e} />
                <span className="ml-auto flex">
                  <GradeField
                    doc={doc}
                    entry={e}
                    label={`${code}'s grade in ${fourYearTermLabel(e.term)}`}
                  />
                </span>
              </div>
              <div className="flex flex-wrap gap-2 empty:hidden">
                <CreditsField entry={e} />
                <CountsAsGenEdFields entry={e} />
              </div>
            </li>
          ))}
        </ul>
        {mine.map((p) => (
          <p key={p.id} className="emph-secondary text-xs">
            <MessageText message={p.title} />
          </p>
        ))}
      </div>
    </section>
  );
}

/**
 * Who taught it, newest term first, from the instructor history: what Plan
 * shows in place of Schedule's sections, since a semester you're planning
 * has none yet. Terms with nobody on record are counted once, not listed.
 */
function WhoTaughtIt({ course }: { course: CourseIndexEntry }) {
  const dept = course.code.slice(0, 4);
  const history = useOfferingHistory([dept]);
  const terms = courseOfferings(history?.depts.get(dept), course.code);
  const taught = terms.filter((o) => o.instructors.length > 0);
  const unknown = terms.length - taught.length;
  return (
    <section aria-label="Who taught it" data-testid="who-taught-it">
      <SectionHeader title="Who taught it" level={3} />
      <div className="space-y-3 px-4 pb-4 text-sm">
        {history === null ? (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-3 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        ) : terms.length === 0 ? (
          <p className="emph-secondary">
            No term in the last {OFFERING_YEARS} years has it on record.
          </p>
        ) : (
          <>
            {taught.length > 0 ? (
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
                {taught.slice(0, 8).map((o) => (
                  <div key={o.termId} className="contents">
                    <dt className="tnum text-muted">{termLabel(o.termId)}</dt>
                    <dd className="min-w-0">{o.instructors.join(", ")}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
            {unknown > 0 ? (
              <p className="emph-secondary text-xs">
                {taught.length === 0
                  ? "There's no record of who taught it."
                  : `${unknown} other ${unknown === 1 ? "semester doesn't" : "semesters don't"} say who taught it.`}
              </p>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}

/** The parts of Plan's course details that can arrive after it's drawn. */
type LatePart = "facts" | "history" | "grades";

/**
 * A part of course details that hadn't arrived when the panel was drawn:
 * one line of the section header's fixed height, its title and where it
 * is ("Loading", "Couldn't load" with Retry), then Show once it's in. It
 * never opens on its own, so its arrival moves nothing below it; Show is
 * the person's own press, which may.
 */
function LateLine({
  title,
  state,
  onShow,
  onRetry,
}: {
  title: string;
  state: "loading" | "failed" | "ready";
  onShow: () => void;
  onRetry?: () => void;
}) {
  return (
    <section aria-label={title} data-late={state}>
      <SectionHeader
        title={title}
        level={3}
        count={
          state === "loading"
            ? "Loading"
            : state === "failed"
              ? "Couldn't load"
              : undefined
        }
        right={
          state === "failed" && onRetry ? (
            <Button size="xs" variant="outline" onClick={onRetry}>
              Retry
            </Button>
          ) : state === "ready" ? (
            <WithTooltip label={`Show ${title.toLowerCase()}`}>
              <Button size="xs" variant="outline" onClick={onShow}>
                Show
              </Button>
            </WithTooltip>
          ) : null
        }
      />
    </section>
  );
}

/** How long course details waits on its facts before drawing what it has, in ms. */
const FACTS_WAIT_MS = 2500;

/**
 * True once `ready` is, or once course details has waited `FACTS_WAIT_MS`
 * for it: a slow or failed source (offline, PlanetTerp down) shows what's
 * in, with its own loading or error words, rather than a skeleton for good.
 */
function useReadyOrLate(ready: boolean): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (ready) return;
    const id = setTimeout(() => setLate(true), FACTS_WAIT_MS);
    return () => clearTimeout(id);
  }, [ready]);
  // Once drawn, it stays drawn.
  const drawn = useRef(false);
  if (ready || late) drawn.current = true;
  return drawn.current;
}

function PanelSkeleton({ code }: { code: CourseCode }) {
  return (
    <div className="px-4 pt-4 pb-3" data-testid="details-loading">
      <span className="ident font-semibold text-sm">{code}</span>
      <Skeleton className="mt-2 h-5 w-2/3" />
      <Skeleton className="mt-4 h-3 w-full" />
      <Skeleton className="mt-2 h-3 w-5/6" />
    </div>
  );
}

/**
 * A code Testudo's course list doesn't have (a transcript's honors code, a
 * typo): what the plan knows of it, Add, and the form to say what it is.
 */
function UnlistedCourse({ code }: { code: CourseCode }) {
  const { target, statusOf } = useModel();
  const { placed, mine } = usePlaced(code);
  const details = placed.find((e) => e.details)?.details ?? null;
  const title = details?.title ? displayTitle(details.title) : null;
  const addable =
    canAdd(placed, statusOf) && !placed.some((e) => e.term === target);
  return (
    <div className="space-y-3 px-4 pt-4 pb-3">
      <header>
        {title ? (
          <>
            <span className="ident font-semibold text-sm">{code}</span>
            <h2 className="emph-title mt-1 text-balance text-lg leading-6">
              {title}
            </h2>
          </>
        ) : (
          <h2 className="emph-title ident text-lg leading-6">{code}</h2>
        )}
        {title ? null : (
          <p className="mt-1 text-muted text-xs" data-testid="unknown-course">
            {code} isn't in Testudo's course list.
            {placed.length > 0
              ? " Check the code, or add its course info below."
              : " Check the code, or keep it as a note to yourself."}
          </p>
        )}
      </header>
      <InYourPlan code={code} placed={placed} mine={mine} />
      {addable ? <AddButton code={code} again={placed.length > 0} /> : null}
      {placed.length > 0 ? (
        <CourseDetailsForm
          // Undo, or a save from another tab, starts the form over.
          key={JSON.stringify([details, placed[0]?.credits])}
          code={code}
          entries={placed}
        />
      ) : null}
      <ReviewsLink code={code} listed={false} />
    </div>
  );
}
