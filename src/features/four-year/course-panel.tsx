import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Plus } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { MessageText } from "~/components/message-text";
import { SectionHeader } from "~/components/panel";
import { termLabel } from "~/core/catalog/terms";
import { displayTitle } from "~/core/four-year/display-title";
import {
  firstSemesterMeetingPrereqs,
  unmetPrereqGroups,
} from "~/core/four-year/prereqs";
import {
  compareFourYearTerms,
  fourYearTermLabel,
} from "~/core/four-year/terms";
import { resolvesWildcard } from "~/core/four-year/wildcards";
import { OFFERING_YEARS } from "~/core/history/offering-pattern";
import { courseOfferings } from "~/core/history/query";
import type { Course, CourseCode } from "~/core/schema";
import type { CourseIndexEntry } from "~/core/schema/course-index";
import type { FourYearCourseEntry, FourYearDoc } from "~/core/schema/four-year";
import { GRADES, type Grade, GradeSchema } from "~/core/schema/transcript";
import { campusTimeWords } from "~/core/words";
import { CourseDetails } from "~/features/course-details/course-details";
import {
  useOfferingHistory,
  useOfferingHistoryStatus,
} from "~/state/offerings";
import {
  ActionMenu,
  ActionMenuRadioGroup,
  ActionMenuRadioItem,
  ActionMenuSeparator,
} from "~/ui/action-menu";
import { Button } from "~/ui/button";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import {
  addCourse,
  entryName,
  moveEntry,
  pickForPlaceholder,
  setGrade,
} from "./actions";
import { CourseDetailsForm } from "./course-details-form";
import { usePlanCourseFacts } from "./course-facts";
import { useIndexEntry } from "./data";
import { CLOSE_DRILL, useModel, usePlanNav } from "./model";
import { showAdded } from "./workbench-store";

// A course, open in Plan's sidebar (`/plan/course/CMSC351`; docs/
// PRODUCT-MODEL.md §2.6): the same course details as Schedule's drill-in
// (~/features/course-details), with Four-year's one action (Add to the
// semester you're planning, or Pick for a placeholder), where the course
// sits in your plan with its grade, and who taught it in place of
// Schedule's sections. The route puts one Back over it (./course-drill.tsx).
// A code Testudo doesn't list keeps the plain panel, with its course info
// form.

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-0.5">
      <dt className="emph-secondary text-xs">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/**
 * A course's unmet prerequisite groups in words, as Problems says them:
 * "CMSC351 and CMSC330", "CMSC216 or MATH141, and CMSC250".
 */
function groupWords(groups: readonly (readonly string[])[]): string {
  const words = groups.map((g) => g.join(" or "));
  if (groups.some((g) => g.length > 1)) return words.join(", and ");
  if (words.length <= 2) return words.join(" and ");
  return `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

/**
 * What the panel's one action does with a course already in your plan
 * (review round 19: CMSC132, planned in Spring 2027, offered "+ Add to Fall
 * 2026" as if it were new, and "Add to Spring 2027", where it was). One
 * copy in a semester still to come moves, as its block's "Move to…" does:
 * you're choosing when to take it. A course you've taken or are taking, or
 * one in the plan twice already, gets another copy, a retake, said so
 * (`repeated-course` in Problems). Not in the plan: Add.
 */
type PlanAction =
  | { kind: "add" }
  | { kind: "move"; entry: FourYearCourseEntry }
  | { kind: "again" };

function planAction(
  placed: readonly FourYearCourseEntry[],
  statusOf: (term: FourYearCourseEntry["term"]) => string,
): PlanAction {
  const [only] = placed;
  if (placed.length === 1 && only && statusOf(only.term) === "planned")
    return { kind: "move", entry: only };
  return placed.length > 0 ? { kind: "again" } : { kind: "add" };
}

/** The action's words: "Add to Fall 2026", "Move to Fall 2026", "Take again in Fall 2026". */
function actionWords(action: PlanAction, term: FourYearCourseEntry["term"]) {
  const name = fourYearTermLabel(term);
  return action.kind === "move"
    ? `Move to ${name}`
    : action.kind === "again"
      ? `Take again in ${name}`
      : `Add to ${name}`;
}

function doAction(
  doc: FourYearDoc,
  code: CourseCode,
  action: PlanAction,
  term: FourYearCourseEntry["term"],
): void {
  if (action.kind === "move") moveEntry(doc, action.entry, term, "menu");
  else showAdded(addCourse(doc, code, term, "search"));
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

/**
 * Where the panel's one action takes the course. Add and Take again go to
 * the semester you're planning: you asked for that one, and the line under
 * says what it's before (information, V3 §2.8). A move never leads with a
 * semester the line then warns against (review round 20: CMSC132, planned
 * in Spring 2027, led with "Move to Fall 2026" over "Fall 2026 is before
 * CMSC131 or CMSC133, and MATH140 in your plan"): it goes to the first
 * semester that has what the course needs, when that's later than where it
 * is, and otherwise there's no move to offer.
 */
function actionTerm(
  action: PlanAction,
  target: FourYearCourseEntry["term"],
  early: ReturnType<typeof useTooEarly>,
): FourYearCourseEntry["term"] | null {
  if (action.kind !== "move" || early === null) return target;
  if (early.first === null) return null;
  return compareFourYearTerms(action.entry.term, early.first) < 0
    ? early.first
    : null;
}

/** The panel's one action for a course that isn't in the semester you're planning. */
function PlanActionButton({
  code,
  placed,
}: {
  code: CourseCode;
  placed: readonly FourYearCourseEntry[];
}) {
  const { doc, target, statusOf } = useModel();
  const action = planAction(placed, statusOf);
  const to = actionTerm(action, target, useTooEarly(code));
  if (to === null) return null;
  const name = fourYearTermLabel(to);
  const tooltip =
    action.kind === "move"
      ? `Move ${code} from ${fourYearTermLabel(action.entry.term)} to ${name}`
      : action.kind === "again"
        ? `Add ${code} to ${name} again, to take it again`
        : `Add ${code} to ${name}`;
  return (
    <WithTooltip label={tooltip}>
      {/* Filled while it's the panel's one action; once the course is in
          the plan, its grade is one too (§2.6). */}
      <Button
        variant={placed.length > 0 ? "outline" : "default"}
        onClick={() => doAction(doc, code, action, to)}
      >
        {action.kind === "move" ? null : <Plus aria-hidden="true" />}
        {actionWords(action, to)}
      </Button>
    </WithTooltip>
  );
}

/**
 * Under the action: whether the semester you're planning comes before what
 * the course needs, from your plan, and the first one that doesn't, unless
 * the course is already there or the action above already goes there.
 * Information, like every prerequisite (V3 §2.8): Add still does what it
 * says where you asked.
 */
function TooEarly({
  code,
  placed,
}: {
  code: CourseCode;
  placed: readonly FourYearCourseEntry[];
}) {
  const { doc, target, statusOf } = useModel();
  const action = planAction(placed, statusOf);
  const early = useTooEarly(code);
  if (early === null) return null;
  const { unmet, first } = early;
  if (first === null)
    return (
      <p className="text-muted text-xs">
        Not in your plan yet: {groupWords(unmet)}.
      </p>
    );
  if (action.kind === "move") {
    // The move above goes to `first` already, or there's none: say why
    // the semester you're planning isn't offered.
    return (
      <p className="text-muted text-xs">
        {actionTerm(action, target, early) === null
          ? `${fourYearTermLabel(target)} is before ${groupWords(unmet)} in your plan, so ${code} stays in ${fourYearTermLabel(action.entry.term)}.`
          : `${fourYearTermLabel(target)} is before ${groupWords(unmet)} in your plan.`}
      </p>
    );
  }
  // Already there (CMSC132 offered "Add to Spring 2027" where it was):
  // just the words.
  const there = placed.some((e) => e.term === first);
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-muted text-xs">
      <span>
        {fourYearTermLabel(target)} is before {groupWords(unmet)} in your plan.
      </span>
      {there ? null : (
        <WithTooltip label={`Add ${code} to ${fourYearTermLabel(first)}`}>
          <button
            type="button"
            onClick={() => doAction(doc, code, action, first)}
            className="inline-flex items-center font-medium text-fg underline underline-offset-2 max-md:min-h-11"
          >
            {actionWords(action, first)}
          </button>
        </WithTooltip>
      )}
    </p>
  );
}

const NO_GRADE = "none";

/**
 * A placed course's grade, as plan data like the rest (docs/decisions.md,
 * "Grades are plan data"): typed here or from the block's right-click menu,
 * with Undo. A grade on a planned semester is an expected grade, and counts
 * toward the projected GPA only.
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
  return (
    <ActionMenu
      title={label}
      tooltip={grade ? `Change ${label}` : `Add ${label}`}
      align="start"
      className="w-[160px]"
      trigger={
        <Button
          variant="outline"
          size="sm"
          aria-label={label}
          className="min-w-24 justify-between max-md:min-h-11"
        >
          <span data-private="">{grade ?? "No grade"}</span>
          <ChevronDown aria-hidden="true" />
        </Button>
      }
    >
      <ActionMenuRadioGroup
        value={grade ?? NO_GRADE}
        onValueChange={(picked) => {
          const next =
            picked === NO_GRADE ? null : GradeSchema.parse(String(picked));
          if (next !== grade) setGrade(doc, entry, next);
        }}
      >
        <ActionMenuRadioItem value={NO_GRADE}>No grade</ActionMenuRadioItem>
        <ActionMenuSeparator />
        {GRADES.map((g) => (
          <ActionMenuRadioItem key={g} value={g}>
            {g}
          </ActionMenuRadioItem>
        ))}
      </ActionMenuRadioGroup>
    </ActionMenu>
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
  const { target } = useModel();
  const nav = usePlanNav();
  const client = useQueryClient();
  const { placed, resolving, mine } = usePlaced(course.code);
  const facts = usePlanCourseFacts(course, target);
  // Drawn once its facts and who taught it are in (or failed, or a moment
  // has passed): drawn as they came, "Who taught it" grew 90 → 274px and
  // pushed Grades 248px down, and the facts regrouped as "Offered" came
  // (review round 15's Screens, at 1440).
  const history = useOfferingHistory([course.code.slice(0, 4)]);
  const historyStatus = useOfferingHistoryStatus(course.code.slice(0, 4));
  const ready = useReadyOrLate(facts.settled && history !== null);
  // Drawn after the wait, what hadn't come waits behind one line, and
  // shows only when asked: what arrives may not move what's below it; a
  // press may (owner, review round 15; docs/RULES.md, L6).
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
  // Already in the semester you're adding to: no second copy (Search's rows
  // say "Added" for the same reason).
  const inTarget = placed.some((e) => e.term === target);
  const code = course.code;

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
  ) : inTarget ? null : (
    <div className="mt-3 space-y-2">
      <PlanActionButton code={code} placed={placed} />
      <TooEarly code={code} placed={placed} />
    </div>
  );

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
      termId={facts.term?.id ?? null}
      offering={facts.offering}
      planetTerp={facts.planetTerp}
      seats={facts.seats}
      strip
      onOpenCourse={(next) =>
        nav.go({ course: next, credit: undefined }, { drill: true })
      }
      action={action}
      aside={<InYourPlan code={code} placed={placed} mine={mine} />}
      seatsFoot={
        facts.term && facts.seatsAsOf ? (
          <SeatsAsOf termName={facts.term.name} asOf={facts.seatsAsOf} />
        ) : null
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
          <WhoTaughtIt course={course} />
        )
      }
    </CourseDetails>
  );
}

/** Where the course sits in your plan, its grade there, and what to know. */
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
  if (placed.length === 0 && mine.length === 0) return null;
  return (
    <dl className="mt-3 space-y-3 text-sm">
      {placed.length > 0 ? (
        <Fact label="In your four-year plan">
          {placed.map((e) => fourYearTermLabel(e.term)).join(", ")}
        </Fact>
      ) : null}
      {placed.length > 0 ? (
        <Fact label={placed.length > 1 ? "Grades" : "Grade"}>
          <ul className="space-y-2">
            {placed.map((e) => (
              <li key={e.id} className="flex items-center gap-3">
                <GradeField
                  doc={doc}
                  entry={e}
                  label={`${code}'s grade in ${fourYearTermLabel(e.term)}`}
                />
                {placed.length > 1 ? (
                  <span className="text-muted text-xs">
                    {fourYearTermLabel(e.term)}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </Fact>
      ) : null}
      {mine.length > 0 ? (
        <Fact label="Worth knowing">
          <ul className="space-y-1">
            {mine.map((p) => (
              <li key={p.id} className="text-xs">
                <MessageText message={p.title} />
              </li>
            ))}
          </ul>
        </Fact>
      ) : null}
    </dl>
  );
}

/** "Spring 2027's seats as of 2:10 PM": the facts card's foot. */
function SeatsAsOf({ termName, asOf }: { termName: string; asOf: string }) {
  // The words move from "2:10 PM" to "yesterday at 2:10 PM" overnight.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  const at = campusTimeWords(asOf, now);
  return (
    <WithTooltip
      label={`Testudo's own seat counts for ${termName}, from ${at}`}
    >
      <p
        // biome-ignore lint/a11y/noNoninteractiveTabindex: the tooltip needs a focus stop
        tabIndex={0}
        className="px-3 py-1.5 text-muted text-xs outline-none focus-visible:bg-hover"
      >
        {termName}'s seats as of {at}
      </p>
    </WithTooltip>
  );
}

/**
 * Who taught it, newest term first, from the instructor history: what
 * Four-year shows in place of Schedule's sections (§2.6, item 5), since a
 * semester you're planning has no sections yet.
 */
function WhoTaughtIt({ course }: { course: CourseIndexEntry }) {
  const dept = course.code.slice(0, 4);
  const history = useOfferingHistory([dept]);
  const terms = courseOfferings(history?.depts.get(dept), course.code);
  return (
    <section aria-label="Who taught it" data-testid="who-taught-it">
      <SectionHeader title="Who taught it" level={3} />
      {history === null ? (
        <div className="flex flex-col gap-2 px-4 pt-3 pb-4">
          <Skeleton className="h-3 w-1/2" />
          <Skeleton className="h-3 w-1/3" />
        </div>
      ) : terms.length === 0 ? (
        <p className="px-4 pt-3 pb-4 text-muted text-sm">
          No term in the last {OFFERING_YEARS} years has it on record.
        </p>
      ) : (
        <dl className="grid grid-cols-[7rem_1fr] gap-x-4 gap-y-2 px-4 pt-3 pb-4 text-sm">
          {terms.slice(0, 8).map((o) => (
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
  );
}

/** The parts of Plan's course details that can arrive after it's drawn. */
type LatePart = "facts" | "history" | "grades";

/**
 * A part of course details that hadn't arrived when the panel was drawn:
 * one line of the section header's fixed height, its title and where it
 * is ("Loading", "Couldn't load" with Retry), then Show once it's in. It
 * never opens on its own, so its arrival moves nothing below it; Show is
 * the person's own press, which may (owner, review round 15; RULES L6).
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
  const { target } = useModel();
  const { placed, mine } = usePlaced(code);
  const details = placed.find((e) => e.details)?.details ?? null;
  const title = details?.title ? displayTitle(details.title) : null;
  const inTarget = placed.some((e) => e.term === target);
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
      {inTarget ? null : <PlanActionButton code={code} placed={placed} />}
      <InYourPlan code={code} placed={placed} mine={mine} />
      {placed.length > 0 ? (
        <CourseDetailsForm
          // Undo, or a save from another tab, starts the form over.
          key={JSON.stringify([details, placed[0]?.credits])}
          code={code}
          entries={placed}
        />
      ) : null}
    </div>
  );
}
