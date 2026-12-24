import { cn } from "cn";
import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { EasternMark } from "~/components/eastern-mark";
import { MessageText } from "~/components/message-text";
import { PanelBody, PanelFooter, SectionHeader } from "~/components/panel";
import { DrawerNoteLine } from "~/components/workbench/drawer-note";
import { DrillControls } from "~/components/workbench/drill-title";
import { wildcardFromId, wildcardLabel } from "~/core/catalog";
import type { SectionRef } from "~/core/catalog/catalog-index";
import { preferenceMark, preferenceOf } from "~/core/generate/preferences";
import { sectionQuality } from "~/core/generate/quality";
import { changesFrom, type PlanChange } from "~/core/generate/result-plan";
import { formatGpa } from "~/core/grades/grades";
import { creditsRange, planCredits } from "~/core/plans/credits";
import type { Meeting, Plan, SectionKey } from "~/core/schema";
import { DAY_SHORT_NAMES, formatTime, TESTUDO_NO_TIMES } from "~/core/time";
import { planConnections, verdictMessage } from "~/core/travel";
import { countWords } from "~/core/words";
import { Fact, Sub } from "~/features/course-details/facts";
import { SeatWords } from "~/features/course-details/seat-words";
import { SeatsFreshnessRow } from "~/features/course-details/seats-freshness";
import {
  meetingKindWords,
  meetingWords,
  saysMeetingKinds,
} from "~/features/course-details/words";
import { useDrillEntry } from "~/features/schedule/drill-entry";
import { closeDrill } from "~/features/schedule/schedule-nav";
import { useSidewaysSwipe } from "~/hooks/use-sideways-swipe";
import { track } from "~/lib/analytics";
import { useLoadedPlanetTerp } from "~/state/data-hooks";
import {
  useCurrentPlan,
  usePlanProblems,
  useTermCatalog,
  useTravel,
} from "~/state/hooks";
import { useUi } from "~/state/ui-store";
import { Button } from "~/ui/button";
import { Collapse } from "~/ui/collapse";
import { ListRow, RowList } from "~/ui/list-row";
import { PhraseLine } from "~/ui/phrase-line";
import { WithTooltip } from "~/ui/tooltip";
import { PREFERENCE_LABELS } from "./filter-words";
import { optionLabel, problemsAgainst } from "./labels";
import { useOptionProblems } from "./option-problems";
import { ResultStepper, stepTo, useResultStep } from "./result-stepper";
import { useGenerateRun } from "./run-store";
import { addResult, coursesOf, isEmptyPlan, nextPlanNameIn } from "./save";

// One generated schedule, drilled into from its row (SPEC §3.9): the calendar
// previews it while this is open. Here is how it compares, every course and
// section with what we know of it, the walks between classes and its
// problems, and at the bottom one action: "Add as Schedule C", or "Add to
// Schedule A" while the open one is empty. There's nothing to compare with
// then, so it says none of that.

/** The result and its rank in the latest run, if it's still there. */
function useResult(resultId: string) {
  const status = useGenerateRun((s) => s.status);
  return useMemo(() => {
    if (status.kind !== "done") return null;
    const i = status.result.results.findIndex((r) => r.id === resultId);
    const result = status.result.results[i];
    return result ? { result, rank: i + 1, request: status.request } : null;
  }, [status, resultId]);
}

/** How a course's section differs from the open plan: "New", "Was 0101". */
function changeWords(change: PlanChange | undefined): string | null {
  if (!change) return null;
  switch (change.kind) {
    case "added":
      return "New";
    case "switched":
      return `Was ${change.from}`;
    case "placed":
      return "Was bookmarked";
    case "unplaced":
    case "dropped":
      return null;
  }
}

/** A detail row's lead: the course code, one width down the list. */
function Code({ code }: { code: string }) {
  return <span className="block w-17 ident font-medium text-sm">{code}</span>;
}

/** One meeting on its own line: "Lecture  MWF 10–10:50am  IRB 0324". */
function MeetingLine({
  meeting,
  kind,
}: {
  meeting: Meeting;
  /** Say the kind first, as course details does (`saysMeetingKinds`). */
  kind: boolean;
}) {
  const when = meetingWords(meeting, { kind: false, place: false });
  const place = meeting.online
    ? meeting.timed
      ? "Online"
      : ""
    : [meeting.building, meeting.room].filter(Boolean).join(" ");
  return (
    <span className="flex min-w-0 items-baseline gap-1.5">
      {kind ? (
        // The kind's whole word, never "Dis" or any piece of one: a 68px column holds "Discussion", the longest.
        <span
          className="w-17 shrink-0 whitespace-nowrap text-muted text-xs"
          data-kind=""
        >
          {meetingKindWords(meeting.kind).long}
        </span>
      ) : null}
      {/* The room under its time where both don't fit, never cut
          ("ARM …"). */}
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
        <span className="tnum whitespace-nowrap">
          {when}
          {meeting.timed ? <EasternMark /> : null}
        </span>
        {place ? (
          <span className="whitespace-nowrap text-muted" data-place="">
            {place}
          </span>
        ) : null}
      </span>
    </span>
  );
}

/**
 * "28 other sections meet at the same times · Show", opening the section
 * numbers in place: a wall of codes up front buried the
 * rest of the details.
 */
function SameTimes({ others }: { others: readonly string[] }) {
  const [open, setOpen] = useState(false);
  const n = others.length;
  return (
    <div className="overflow-hidden text-muted text-xs">
      {/* Between whole phrases only: "meet at the same / times ·
          Show" at 320px. */}
      <PhraseLine
        phrases={[
          `${n === 1 ? "1 other section meets" : `${n} other sections meet`} at the same times`,
          <WithTooltip
            key="show"
            label={
              open ? "Hide the section numbers" : "Show the section numbers"
            }
          >
            <Button
              variant="link"
              size="sm"
              className="h-auto p-0 text-xs"
              aria-expanded={open}
              onClick={() => setOpen(!open)}
            >
              {open ? "Hide" : "Show"}
            </Button>
          </WithTooltip>,
        ]}
      />
      <Collapse open={open} speed="slow">
        <p className="pt-0.5">
          <span className="ident text-fg">{others.join(", ")}</span>. Rooms may
          differ. Switch any time in course details.
        </p>
      </Collapse>
    </div>
  );
}

/** A generated plan's drill-in (`/schedule/result/$resultId`). */
export function ResultDetails() {
  const entry = useDrillEntry("generated-plan");
  const found = useResult(entry.resultId);
  const current = useCurrentPlan();
  const catalog = useTermCatalog(found?.request.termId ?? null);
  const instructors = useLoadedPlanetTerp();
  const { travel, campus } = useTravel();
  const currentProblems = usePlanProblems();

  const courses = useMemo(
    () => (found ? coursesOf(found.result, found.request) : []),
    [found],
  );
  const plan = current?.plan ?? null;
  const preview: Plan | null = useMemo(
    () =>
      plan && found
        ? { ...plan, courses, name: optionLabel(found.rank) }
        : null,
    [plan, courses, found],
  );
  const changes = useMemo(
    () => (plan && !isEmptyPlan(plan) ? changesFrom(plan, courses) : []),
    [plan, courses],
  );
  const refs = useMemo(
    (): SectionRef[] =>
      found && catalog
        ? found.result.sections.flatMap((k) => {
            const ref = catalog.index.sections.get(k);
            return ref ? [ref] : [];
          })
        : [],
    [found, catalog],
  );
  // Ratings and GPAs per section, joined the way the ranking joined them.
  const quality = useMemo(
    () =>
      sectionQuality(
        refs.map((r) => r.course),
        [...instructors.values()],
      ),
    [refs, instructors],
  );
  const walks = useMemo(
    () =>
      planConnections(refs, travel, campus).filter(
        (c) => c.verdict !== "unknown",
      ),
    [refs, travel, campus],
  );
  const check = useOptionProblems(found?.request.termId ?? null);
  const problems = useMemo(() => check(courses), [check, courses]);
  const before = currentProblems.filter((p) => p.severity !== "info").length;

  // The preview sets both the week's scale and the note above these
  // details. Publish it before paint so neither jumps a frame later.
  const label = found ? optionLabel(found.rank) : null;
  useLayoutEffect(() => {
    if (!preview || !label) return;
    const shown = { plan: preview, label };
    useUi.getState().setPreviewPlan(shown);
    return () => {
      if (useUi.getState().previewPlan === shown)
        useUi.getState().setPreviewPlan(null);
    };
  }, [preview, label]);
  // Left is on, as a page turns.
  const step = useResultStep(entry.resultId);
  const swipe = useSidewaysSwipe((to) =>
    stepTo((to === "left" ? step?.next : step?.previous) ?? null),
  );
  const rank = found?.rank;
  useEffect(() => {
    if (rank) track("generate_result_previewed", { rank });
  }, [rank]);

  if (!found || !catalog || !current)
    return (
      <PanelBody className="px-4 py-3 text-sm text-muted">
        Finding this schedule…
      </PanelBody>
    );

  const { result, request } = found;
  const changeOf = new Map(changes.map((c) => [c.courseCode, c]));
  const left = changes.filter(
    (c) => c.kind === "dropped" || c.kind === "unplaced",
  );
  const filledFor = new Map(result.filled.map((f) => [f.courseCode, f]));
  const chosen = new Set<string>(result.sections);
  const s = result.stats;
  const why = preferenceOf(request.rankBy);
  const planName = current.plan.name;
  const fills = isEmptyPlan(current.plan);
  const name = fills ? planName : nextPlanNameIn(request.termId);

  return (
    <>
      <DrillControls>
        <ResultStepper resultId={entry.resultId} />
      </DrillControls>
      <PanelBody className="touch-pan-y touch-pinch-zoom pb-6" {...swipe}>
        <DrawerNoteLine at="drill" />
        <div className="px-4 pt-3 pb-2">
          {/* The header beside Back says which option this is. */}
          <h2 className="sr-only">{optionLabel(found.rank)}</h2>
          <dl>
            {s.fewestOpenSeats !== null ? (
              <Fact label="Fewest seats">
                {s.fewestOpenSeats === 0 ? (
                  <span className="text-warn">Full</span>
                ) : (
                  `${s.fewestOpenSeats} open`
                )}
              </Fact>
            ) : null}
            <Fact label="Problems">
              {problems.length === 0 ? "None" : problems.length}
              {fills ? null : (
                <>
                  {" "}
                  <Sub>
                    <span aria-hidden="true">· </span>
                    {problemsAgainst(problems.length, before, planName)}
                  </Sub>
                </>
              )}
            </Fact>
            <Fact label="Week">
              {countWords(s.daysOnCampus, "day")} on campus
              {s.firstClass !== null && s.lastClass !== null ? (
                <>
                  {" "}
                  <Sub>
                    {formatTime(s.firstClass)} to {formatTime(s.lastClass)}
                    <EasternMark />
                  </Sub>
                </>
              ) : null}
            </Fact>
            {why !== "safest-seats" || s.fewestOpenSeats === null ? (
              <Fact label={PREFERENCE_LABELS[why]}>
                {preferenceMark(why, result.breakdown, s).words}
              </Fact>
            ) : null}
            {result.equivalents.count > 1 ? (
              <Fact label="Same week">
                {result.equivalents.count.toLocaleString("en-US")} ways{" "}
                <Sub>with sections at the same times</Sub>
              </Fact>
            ) : null}
            <Fact label="Credits">
              {creditsRange(planCredits({ courses }, catalog.index))}
            </Fact>
            {s.avgRating !== null && why !== "best-rated" ? (
              <Fact label="Average rating">★ {s.avgRating.toFixed(1)}</Fact>
            ) : null}
            {s.avgGpa !== null && why !== "higher-gpa" ? (
              <Fact label="Average GPA">{formatGpa(s.avgGpa)}</Fact>
            ) : null}
          </dl>
        </div>

        <SectionHeader
          title="Courses"
          count={
            fills ? refs.length : `${refs.length}, compared with ${planName}`
          }
        />
        <RowList as="ul" divided aria-label="Courses and sections">
          {refs.map(({ course, section }) => {
            const key: SectionKey = `${course.code}-${section.code}`;
            const q = quality.get(key);
            const change = changeWords(changeOf.get(course.code));
            const filled = filledFor.get(course.code);
            const wildcard = filled ? wildcardFromId(filled.wildcard) : null;
            const same =
              result.equivalents.byCourse
                .find((c) => c.courseCode === course.code)
                ?.sectionCodes.filter(
                  (code) => !chosen.has(`${course.code}-${code}`),
                ) ?? [];
            const kinds = saysMeetingKinds(course);
            return (
              <ListRow
                as="li"
                key={key}
                align="start"
                data-testid={`result-section-${key}`}
                className="text-sm"
                lead={<Code code={course.code} />}
              >
                {/* The title has the row's width; what changed sits by the
                    section it's about ("0303 Was 0103"), where beside the
                    title it cut "Organization of Programmin…" short. */}
                {/* Pretty: no last line of one short word ("Statistics /
                    I"). */}
                <div className="line-clamp-2 text-pretty" title={course.title}>
                  {course.title}
                </div>
                {/* Wraps rather than truncating: its end is the rating
                    and GPA, numbers a cut-off "3…" made useless. Between
                    whole phrases only: "★" alone at a line's end,
                    its rating on the next. */}
                <div className="tnum overflow-hidden text-muted text-xs">
                  <PhraseLine
                    phrases={[
                      <span key="code">
                        <span className="ident text-fg">{section.code}</span>
                        {change ? (
                          <span className="ml-1.5 text-fg">{change}</span>
                        ) : null}
                      </span>,
                      section.instructors.length > 0
                        ? section.instructors.join(", ")
                        : "Instructor TBA",
                      ...(q?.rating != null
                        ? [`★ ${q.rating.toFixed(1)}`]
                        : []),
                    ]}
                  />
                </div>
                <div className="mt-0.5 flex flex-col text-xs">
                  {section.meetings.length > 0 ? (
                    section.meetings.map((m, i) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: meetings are positional and never reorder
                      <MeetingLine key={i} meeting={m} kind={kinds} />
                    ))
                  ) : (
                    <span className="text-muted">{TESTUDO_NO_TIMES}</span>
                  )}
                </div>
                <div className="text-xs">
                  <SeatWords
                    seats={catalog.seats?.seats ?? null}
                    sectionKey={key}
                  />
                  {wildcard ? (
                    <span className="text-muted">
                      {" "}
                      · for {wildcardLabel(wildcard)}
                    </span>
                  ) : null}
                </div>
                {same.length > 0 ? <SameTimes others={same} /> : null}
              </ListRow>
            );
          })}
          {left.map((c) => (
            <ListRow
              as="li"
              key={c.courseCode}
              className="text-sm text-muted"
              lead={<Code code={c.courseCode} />}
            >
              {c.kind === "unplaced"
                ? `Bookmarked, not placed (was ${c.from})`
                : "Left out of this schedule"}
            </ListRow>
          ))}
        </RowList>
        {/* The rows quote seats: when Testudo counted them. */}
        <SeatsFreshnessRow termId={request.termId} />

        {walks.length > 0 ? (
          <>
            <SectionHeader title="Walks" count={walks.length} />
            <RowList as="ul" divided aria-label="Walks between classes">
              {walks.map((c) => (
                <ListRow
                  as="li"
                  key={c.id}
                  align="start"
                  className="text-sm"
                  lead={
                    <span className="block w-17 text-muted">
                      {DAY_SHORT_NAMES[c.day]}
                    </span>
                  }
                >
                  <div className="ident">
                    {c.from.building} → {c.to.building}
                  </div>
                  <div
                    className={cn(
                      "text-xs",
                      c.verdict === "insufficient" || c.verdict === "tight"
                        ? "text-warn"
                        : "text-muted",
                    )}
                  >
                    <MessageText message={verdictMessage(c)} />
                  </div>
                </ListRow>
              ))}
            </RowList>
          </>
        ) : null}

        {problems.length > 0 ? (
          <>
            <SectionHeader title="Problems" count={problems.length} />
            <RowList as="ul" divided aria-label="Problems">
              {problems.map((p) => (
                <ListRow as="li" key={p.id} className="text-sm">
                  <div>
                    <MessageText message={p.title} />
                  </div>
                  <div className="text-muted text-xs">
                    <MessageText message={p.detail} />
                  </div>
                </ListRow>
              ))}
            </RowList>
          </>
        ) : null}
      </PanelBody>
      <PanelFooter>
        <WithTooltip
          label={
            fills
              ? `Puts these classes on ${name}. You can undo.`
              : `Adds it as ${name}, a new schedule tab, and opens it. You can undo.`
          }
        >
          <Button
            className="flex-1"
            onClick={() => {
              addResult(result, request, current);
              useUi.getState().setPreviewPlan(null);
              closeDrill();
            }}
          >
            Add {fills ? "to" : "as"} {name}
          </Button>
        </WithTooltip>
      </PanelFooter>
    </>
  );
}
