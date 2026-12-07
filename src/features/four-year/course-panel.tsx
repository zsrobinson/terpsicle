import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Plus } from "lucide-react";
import { type ReactNode, useMemo } from "react";
import { MessageText } from "~/components/message-text";
import { OfferingStrip } from "~/components/offering-strip";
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
import {
  offeredTermsIn,
  offeringLine,
  offeringRecord,
  offeringStrip,
  offeringSummary,
} from "~/core/history/offering-pattern";
import { type CourseCode, GEN_ED_LABELS } from "~/core/schema";
import type { CourseIndexEntry } from "~/core/schema/course-index";
import type { FourYearCourseEntry, FourYearDoc } from "~/core/schema/four-year";
import { GRADES, type Grade, GradeSchema } from "~/core/schema/transcript";
import { useOfferingHistory } from "~/state/offerings";
import {
  ActionMenu,
  ActionMenuRadioGroup,
  ActionMenuRadioItem,
  ActionMenuSeparator,
} from "~/ui/action-menu";
import { Button } from "~/ui/button";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import { addCourse, entryName, pickForPlaceholder, setGrade } from "./actions";
import { CourseDetailsForm } from "./course-details-form";
import { useFourYearFacts, useIndexEntry } from "./data";
import { CLOSE_DRILL, useModel, usePlanNav } from "./model";
import { showAdded } from "./workbench-store";

// A course, open in the sidebar (`?course=CMSC351`): what the index knows
// about it, where it is in the plan, and Add (or Pick, for a placeholder).
// The sidebar puts one Back over it, like the scheduler's drill-ins
// (plan-sidebar.tsx), and its head reads like Schedule's course details:
// the code and credits, then the title as the heading.

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-0.5">
      <dt className="emph-secondary text-xs">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** "Fall 2025, Spring 2026 and 3 more", newest first: until the history's in. */
function offeredWords(offered: readonly string[]): string {
  const names = offered.slice(0, 3).map(fourYearTermLabel);
  const more = offered.length - names.length;
  return more > 0 ? `${names.join(", ")} and ${more} more` : names.join(", ");
}

/**
 * "Usually offered", as Schedule's course details say it (docs/decisions.md,
 * "Offering patterns from the history"): the course's pattern from the
 * instructor history and the index's terms, its next offering after the
 * semester you're adding to, and the strip. Null while the history loads.
 */
function UsuallyOffered({
  course,
  after,
}: {
  course: CourseIndexEntry;
  after: string | null;
}) {
  const latest = useFourYearFacts((s) => s.latestTermId);
  const listed = useFourYearFacts((s) => s.listedTermIds);
  const codes = useMemo(() => [course.code, ...course.crossListings], [course]);
  const history = useOfferingHistory(
    useMemo(() => codes.map((c) => c.slice(0, 4)), [codes]),
  );
  const offering = useMemo(() => {
    if (!history || !latest) return null;
    const offered = offeredTermsIn(history.depts, codes);
    for (const term of course.offered) offered.add(term);
    const recorded = new Set([...history.recorded, ...listed]);
    const summary = offeringSummary({ offered, recorded, now: latest });
    return {
      summary,
      line: offeringLine(summary, after ?? latest, listed, offered),
      cells: offeringStrip({ offered, recorded, now: latest }),
    };
  }, [history, latest, listed, codes, course, after]);
  if (!offering)
    return course.offered.length > 0 ? (
      <Fact label="Offered">{offeredWords(course.offered)}</Fact>
    ) : null;
  const { line, cells, summary } = offering;
  const record =
    offeringRecord(summary) ??
    (summary.pattern.kind === "summer-or-winter"
      ? "Offered mostly in summer or winter terms."
      : "Too few fall and spring semesters on record to tell.");
  return (
    <Fact label="Usually offered">
      <WithTooltip
        label={`${record} An estimate from past semesters, not a promise.`}
      >
        <div data-testid="plan-usually-offered">
          <p>
            {line.words}
            {line.next ? (
              <span className="text-muted">
                {" "}
                · {line.next.likely ? "Next likely" : "Next"}{" "}
                {fourYearTermLabel(line.next.termId)}
              </span>
            ) : null}
          </p>
          <OfferingStrip
            className="mt-1 flex"
            cells={cells}
            label={
              offeringRecord(summary) ?? "When it was offered, fall and spring"
            }
          />
        </div>
      </WithTooltip>
      {/* Said, not only in the tooltip: this is our reading of the record,
          and Testudo's own list is the word on a term it has. */}
      <p className="mt-1 text-muted text-xs">
        An estimate from the semesters Testudo has listed since{" "}
        {cells[0] ? fourYearTermLabel(cells[0].termId) : "2018"}, not a promise.
      </p>
    </Fact>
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
 * Under Add: whether the semester you're adding to comes before what the
 * course needs, from your plan, and the first one that doesn't. Information,
 * like every prerequisite (V3 §2.8): Add still adds where you asked.
 */
function TooEarly({ code }: { code: CourseCode }) {
  const { doc, target, lookup } = useModel();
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
  if (target === "before" || unmet.length === 0) return null;
  const first = firstSemesterMeetingPrereqs(doc, entry, lookup);
  if (first === null)
    return (
      <p className="text-muted text-xs">
        Not in your plan yet: {groupWords(unmet)}.
      </p>
    );
  if (compareFourYearTerms(first, target) <= 0) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-muted text-xs">
      <span>
        {fourYearTermLabel(target)} is before {groupWords(unmet)} in your plan.
      </span>
      <WithTooltip label={`Add ${code} to ${fourYearTermLabel(first)}`}>
        <button
          type="button"
          onClick={() => showAdded(addCourse(doc, code, first, "search"))}
          className="inline-flex items-center font-medium text-fg underline underline-offset-2 max-md:min-h-11"
        >
          Add to {fourYearTermLabel(first)}
        </button>
      </WithTooltip>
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

export function CoursePanel({ code }: { code: CourseCode }) {
  const { doc, target, problems } = useModel();
  const nav = usePlanNav();
  const course = useIndexEntry(code);
  const client = useQueryClient();
  const placed = doc.entries.filter(
    (e): e is FourYearCourseEntry => e.kind === "course" && e.code === code,
  );
  const details = placed.find((e) => e.details)?.details ?? null;
  const placeholder = nav.search.wildcard
    ? doc.entries.find((e) => e.id === nav.search.wildcard)
    : undefined;
  const resolving = placeholder?.kind === "wildcard" ? placeholder : null;
  const mine = problems.filter((p) =>
    p.subjects.some(
      (s) => s.kind === "entry" && placed.some((e) => e.id === s.entryId),
    ),
  );
  const credits = course
    ? course.credits.min === course.credits.max
      ? `${course.credits.min} ${course.credits.min === 1 ? "credit" : "credits"}`
      : `${course.credits.min}–${course.credits.max} credits`
    : null;
  const title = course
    ? course.title
    : details?.title
      ? displayTitle(details.title)
      : null;
  // Already in the semester you're adding to: no second copy (Search's rows
  // say "Added" for the same reason).
  const inTarget = placed.some((e) => e.term === target);

  return (
    <div className="flex flex-col">
      <div className="space-y-3 px-4 pt-4 pb-3">
        <header>
          {course === undefined ? (
            <>
              <span className="ident font-semibold text-sm">{code}</span>
              <Skeleton className="mt-2 h-5 w-2/3" />
            </>
          ) : title ? (
            <>
              <div className="flex items-center gap-2">
                <span className="ident font-semibold text-sm">{code}</span>
                {credits ? (
                  <span className="tnum text-muted text-xs">{credits}</span>
                ) : null}
              </div>
              <h2 className="emph-title mt-1 text-balance text-base leading-5">
                {title}
              </h2>
            </>
          ) : (
            <h2 className="emph-title ident text-base leading-5">{code}</h2>
          )}
          {course === null && !title ? (
            <p className="mt-1 text-muted text-xs">
              {code} isn't in Testudo's course list.
              {placed.length > 0
                ? " Check the code, or add its course info below."
                : " Check the code, or keep it as a note to yourself."}
            </p>
          ) : null}
        </header>

        {resolving && course ? (
          <WithTooltip
            label={`Put ${code} in place of ${entryName(resolving)}`}
          >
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
        ) : inTarget ? null : (
          <div className="space-y-2">
            <WithTooltip label={`Add ${code} to ${fourYearTermLabel(target)}`}>
              <Button
                variant={placed.length > 0 ? "outline" : "default"}
                onClick={() =>
                  showAdded(addCourse(doc, code, target, "search"))
                }
              >
                <Plus aria-hidden="true" />
                Add to {fourYearTermLabel(target)}
              </Button>
            </WithTooltip>
            {course ? <TooEarly code={code} /> : null}
          </div>
        )}

        <dl className="space-y-3">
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
          {course && course.genEds.length > 0 ? (
            <Fact label="GenEd">
              <ul className="space-y-0.5">
                {course.genEds.map((group, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: groups are positional
                  <li key={i}>
                    {group.map((option, k) => (
                      <span key={option.code}>
                        {k > 0 ? (
                          <span className="text-muted"> or </span>
                        ) : null}
                        <span className="ident">{option.code}</span>{" "}
                        <span className="text-muted text-xs">
                          {option.condition ?? GEN_ED_LABELS[option.code] ?? ""}
                        </span>
                      </span>
                    ))}
                  </li>
                ))}
              </ul>
            </Fact>
          ) : null}
          {course?.prerequisite ? (
            <Fact label="Prerequisite">
              Testudo says: {course.prerequisite}
            </Fact>
          ) : null}
          {course?.corequisite ? (
            <Fact label="Corequisite">{course.corequisite}</Fact>
          ) : null}
          {course?.restriction ? (
            <Fact label="Restriction">{course.restriction}</Fact>
          ) : null}
          {course ? (
            <UsuallyOffered
              course={course}
              after={target === "before" ? null : target}
            />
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

        {course === null && placed.length > 0 ? (
          <CourseDetailsForm
            // Undo, or a save from another tab, starts the form over.
            key={JSON.stringify([details, placed[0]?.credits])}
            code={code}
            entries={placed}
          />
        ) : null}
      </div>
    </div>
  );
}
