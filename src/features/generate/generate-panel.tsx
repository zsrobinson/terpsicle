import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import {
  PanelBody,
  PanelFooter,
  PanelHeader,
  PanelNote,
  SectionHeader,
} from "~/components/panel";
import { DrawerNoteLine } from "~/components/workbench/drawer-note";
import { courseColors } from "~/core/color";
import {
  draftCourseCodes,
  relaxDraft,
  requestItems,
  withFourYearColumn,
} from "~/core/generate/draft";
import { type GenerateChips, sameChips } from "~/core/generate/url";
import type {
  FilterCount,
  GenerateDraft,
  GenerateRequest,
  Relaxable,
  Relaxation,
} from "~/core/schema";
import { useCatalogFailure } from "~/features/schedule/catalog-error";
import { useFocusRequest } from "~/features/schedule/focus-request";
import { showMissingOption } from "~/features/schedule/schedule-nav";
import { useGenerateView, useInView } from "~/features/schedule/schedule-view";
import { useOnline } from "~/hooks/use-online";
import { track } from "~/lib/analytics";
import { useCatalogFreshness } from "~/state/data-hooks";
import {
  fourYearLinkDb,
  readFourYearColumn,
  useLiveQuery,
} from "~/state/four-year-link";
import {
  draftFor,
  type FourYearSemester,
  useGenerateDrafts,
} from "~/state/generate-drafts";
import {
  useActiveTerm,
  useCoursesKnown,
  useCurrentPlan,
  useTermCatalog,
} from "~/state/hooks";
import { useUi } from "~/state/ui-store";
import { useWorkspace } from "~/state/workspace-store";
import { Button } from "~/ui/button";
import { InlineError } from "~/ui/inline-error";
import { BackButton } from "~/ui/page-header";
import { RowSkeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import { AddFrom, CourseList } from "./course-list";
import { FilterFields, PreferSetting } from "./filter-fields";
import { pickChips, useGenerateFromUrl } from "./generate-url";
import { NOT_FOUND_TITLE } from "./labels";
import { NothingFits } from "./nothing-fits";
import { BestOf, Results, ResultsSkeleton } from "./results";
import {
  chipsChangedSinceRun,
  type GenerateView,
  runGenerate,
  runLive,
  sameSchedule,
  showGenerateView,
  stopGenerate,
  useGenerateRun,
} from "./run-store";
import { useDraft } from "./use-draft";

// The Generate tab (SPEC §3.9; PRODUCT-MODEL /schedule/generate): Courses to
// fit, Filters, Prefer, and a pinned footer with the one filled button,
// Generate plans. The results replace the form in the same panel, under a
// header whose Back reads "Edit"; Prefer stays above them. The canvas answers
// throughout: a course's row draws its sections as ghosts, a result's row
// previews the whole plan. Generating creates plans; it never edits the open
// one. No sparkles: this is search, not an LLM (DESIGN §4).

/** The form asks for the courses a run was for. */
function sameItems(request: GenerateRequest, draft: GenerateDraft): boolean {
  return (
    JSON.stringify(request.items) === JSON.stringify(requestItems(draft.items))
  );
}

const plans = (n: number) => (n === 1 ? "1 schedule" : `${n} schedules`);

/**
 * Form or results. Back and Forward change the URL's; the run store
 * remembers it for the next time the tab opens. (The shell replaces a
 * `?view=results` whose results are gone.)
 */
function useShownView(): GenerateView {
  const view = useGenerateView();
  useEffect(() => useGenerateRun.getState().setView(view), [view]);
  return view;
}

/** "Plan A", "your four-year plan", or both: where an untouched list came from. */
function prefillWords(
  planName: string | null,
  semester: FourYearSemester | null,
): string | null {
  const fourYear =
    semester && semester.courses.length + semester.placeholders.length > 0
      ? "your four-year plan"
      : null;
  if (planName && fourYear) return `${planName} and ${fourYear}`;
  return planName ?? fourYear;
}

export function GeneratePanel() {
  const { term, termId } = useActiveTerm();
  const current = useCurrentPlan();
  const catalog = useTermCatalog(termId);
  const plan = current?.plan ?? null;
  const online = useOnline();
  const freshness = useCatalogFreshness(termId, null);
  // The four-year plan's semester for this term, live: Plan in another tab.
  const column = useLiveQuery(termId, () =>
    termId
      ? readFourYearColumn(fourYearLinkDb(), termId).catch(() => null)
      : Promise.resolve(null),
  );
  const semester: FourYearSemester | null = column?.hasDoc ? column : null;
  const [draft, update, prefilled] = useDraft(termId, plan, semester);
  const client = useQueryClient();
  const blocks = useWorkspace((s) => s.blocks);
  const travel = useWorkspace((s) => s.travel);
  const status = useGenerateRun((s) => s.status);
  const refreshing = useGenerateRun((s) => s.refreshing);
  const runTermId = useGenerateRun((s) => s.termId);
  const view = useShownView();
  const inputRef = useFocusRequest("generate");
  // Generate plans pressed with nothing to fit: "Add a course first".
  const [needsCourse, setNeedsCourse] = useState(false);
  // This browser's plans, its forms and its four-year plan have been read.
  const restored = useUi((s) => s.restored);
  const inputsRead = restored && current !== null && column !== undefined;
  useGenerateFromUrl(termId, plan, semester, inputsRead);

  const blockCount = useMemo(
    () => blocks.filter((b) => b.termId === termId).length,
    [blocks, termId],
  );
  const runnable = requestItems(draft.items).length > 0;
  // The form draws once the schedule is read and each of its courses is
  // known (its title, or that the term doesn't have it), or the catalog
  // can't say: then its rows are their final height from the first frame.
  const formCodes = useMemo(() => draftCourseCodes(draft.items), [draft.items]);
  const formReady = useCoursesKnown(termId, formCodes) && current !== null;
  // No catalog, and none saved: nothing's coming, so nothing shimmers. The
  // canvas says what failed, with Try again.
  const failed = useCatalogFailure() !== null;
  const shared = current?.source === "shared";
  const mine = runTermId === termId ? status : { kind: "idle" as const };
  const missingOption = useGenerateRun((s) => s.missingOption);
  const restoring =
    useInView(({ drill }) => drill?.kind === "generated-plan") &&
    status.kind === "idle" &&
    inputsRead;
  useEffect(() => {
    // The id identifies sections, not a rank. Use the ordinary run so
    // ratings, conflicts, wildcards and the stepper all agree with the list.
    if (
      !restoring ||
      !termId ||
      useGenerateRun.getState().status.kind !== "idle"
    )
      return;
    if (shared || !runnable) showMissingOption();
    else void runGenerate(termId, draft, client);
  }, [restoring, termId, shared, runnable, draft, client]);
  const busy = mine.kind === "loading" || mine.kind === "running";
  const done = mine.kind === "done" ? mine : null;
  const showResults = !shared && view === "results" && (busy || done !== null);
  // Same courses, filters and blocks: the last run's results are still right.
  // biome-ignore lint/correctness/useExhaustiveDependencies: sameSchedule reads the workspace's blocks and travel
  const stands = useMemo(
    () =>
      done !== null &&
      sameItems(done.request, draft) &&
      sameChips(done.request, draft) &&
      sameSchedule(done.request, draft),
    [done, draft, blocks, travel],
  );
  // What each filter took out, while the form still says what was run.
  const counts = useMemo(
    (): ReadonlyMap<Relaxable, FilterCount> | null =>
      done && stands
        ? new Map(done.result.filterCounts.map((c) => [c.constraint, c]))
        : null,
    [done, stands],
  );

  // Live results: a filter or Prefer changed since the last run, so run
  // again (the run store waits for a burst of changes to settle).
  useEffect(() => {
    if (termId && !shared && chipsChangedSinceRun(termId, draft))
      runLive(termId, draft, client);
  }, [termId, shared, draft, client]);

  useEffect(() => {
    if (runnable) setNeedsCourse(false);
  }, [runnable]);

  const generate = () => {
    if (!termId) return;
    if (!runnable) {
      // Not disabled: pressed, it says what's missing and where it goes.
      setNeedsCourse(true);
      inputRef.current?.focus();
      return;
    }
    if (!missingOption && stands) showGenerateView("results");
    else void runGenerate(termId, draft, client);
  };
  // "Add from…" offers the semester only while it'd add something.
  const fourYear =
    column &&
    termId &&
    withFourYearColumn(draft.items, column).length > draft.items.length
      ? {
          courses: column.courses,
          placeholders: column.placeholders,
          onGenerate: () => {
            const next = {
              ...draft,
              items: withFourYearColumn(draft.items, column),
            };
            update(() => next);
            track("four_year_handoff", { outcome: "generated" });
            void runGenerate(termId, next, client);
          },
        }
      : null;
  const relax = (r: Relaxation) => {
    if (!termId) return;
    const next = relaxDraft(
      draftFor(useGenerateDrafts.getState().drafts, termId, plan, semester),
      r.patch,
    );
    update(() => next);
    // The address has the filters: a reload would bring this one back.
    showGenerateView("results");
    track("generate_relaxation_applied", { constraint: r.constraint });
    void runGenerate(termId, next, client, { relaxed: true });
  };
  const chips = (next: Partial<GenerateChips>) => {
    if (termId) pickChips(termId, plan, { ...draft, ...next }, semester);
  };

  const colors = useMemo(
    // One color per course across every row, as adding one would pick them.
    () =>
      courseColors(
        draftCourseCodes(draft.items).map((courseCode) => ({
          courseCode,
          meetings: [],
        })),
        current?.colors ?? {},
      ),
    [draft.items, current?.colors],
  );
  const termName = term?.name ?? "this term";
  // The plans the filters' and Prefer's cards chart: the last run's, while
  // it's for these courses.
  const cardPlans =
    done && sameItems(done.request, draft) ? done.result.results : null;
  const prefer = (
    <PreferSetting
      rankBy={draft.rankBy}
      plans={cardPlans}
      onChange={(rankBy, factor) => {
        chips({ rankBy });
        track("generate_preference_changed", { factor });
      }}
    />
  );
  const from = prefilled
    ? prefillWords(
        plan && plan.termId === termId && plan.courses.length > 0
          ? plan.name
          : null,
        semester,
      )
    : null;
  const offline = !online || freshness?.reason === "offline";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {showResults ? (
        <PanelHeader
          lead={
            <WithTooltip label="Change the courses and filters">
              <BackButton
                onClick={() => {
                  if (busy) stopGenerate();
                  else showGenerateView("form");
                }}
                className="shrink-0"
              >
                Edit
              </BackButton>
            </WithTooltip>
          }
          title={
            busy
              ? "Generating"
              : done && done.result.results.length > 0
                ? plans(done.result.results.length)
                : "Results"
          }
          // The count isn't a live region: it changes many times a second,
          // and the start and the end are announced once, below.
          status={
            busy ? (
              mine.kind === "running" && mine.steps > 0 ? (
                `${mine.steps.toLocaleString("en-US")} checked`
              ) : (
                "Loading sections"
              )
            ) : done && done.result.results.length > 0 ? (
              <BestOf request={done.request} result={done.result} />
            ) : null
          }
          right={
            busy ? (
              <WithTooltip label="Stop searching and go back to the form">
                <Button variant="ghost" size="sm" onClick={stopGenerate}>
                  Stop
                </Button>
              </WithTooltip>
            ) : null
          }
        />
      ) : (
        <PanelHeader tool title="Generate" />
      )}
      <p role="status" className="sr-only">
        {refreshing
          ? "Updating the schedules…"
          : done && showResults
            ? done.result.results.length === 0
              ? done.result.truncated
                ? `${NOT_FOUND_TITLE}.`
                : "No schedules fit."
              : `Found ${plans(done.result.results.length)}.`
            : ""}
      </p>
      {/* The form and the results are two views, each its own scroll area:
          one starts at its top, and neither moves as the other comes. */}
      <PanelBody key={showResults ? "results" : "form"}>
        <div className="flex min-h-full flex-col">
          {missingOption && !showResults ? (
            <PanelNote>That option is no longer available.</PanelNote>
          ) : null}
          {shared ? (
            <PanelNote className="pt-4">
              You're looking at a shared schedule. Close it to generate
              schedules of your own.
            </PanelNote>
          ) : showResults ? (
            busy || !catalog || !done ? (
              <>
                <div className="px-4 pt-2">{prefer}</div>
                <ResultsSkeleton />
              </>
            ) : done.result.results.length > 0 ? (
              <>
                {/* A phone's; on a desktop the canvas hint says it. */}
                <DrawerNoteLine at="tool" />
                <Results
                  request={done.request}
                  result={done.result}
                  index={catalog.index}
                  colors={colors}
                  plan={current?.plan ?? null}
                  termName={termName}
                  refreshing={refreshing}
                  prefer={prefer}
                />
              </>
            ) : (
              <NothingFits
                request={done.request}
                result={done.result}
                index={catalog.index}
                colors={colors}
                termName={termName}
                onRelax={relax}
              />
            )
          ) : !formReady && failed ? (
            <PanelNote>
              You can generate schedules once the catalog loads.
            </PanelNote>
          ) : !formReady ? (
            // Nothing under the rows until they're in, so nothing moves.
            <>
              <SectionHeader title="Courses to fit" />
              <RowSkeleton
                rows={Math.max(3, formCodes.length)}
                label="Loading your courses"
              />
            </>
          ) : (
            <>
              {offline ? (
                <p className="px-4 pt-3 text-muted text-xs">
                  {freshness?.reason === "offline"
                    ? `Offline · using the catalog from ${freshness.at}`
                    : "Offline · using the saved catalog"}
                </p>
              ) : null}
              <SectionHeader
                title="Courses to fit"
                right={
                  <AddFrom
                    items={draft.items}
                    update={update}
                    plan={plan}
                    fourYear={fourYear}
                    termName={termName}
                  />
                }
              />
              <CourseList
                items={draft.items}
                update={update}
                index={catalog?.index}
                complete={catalog?.complete ?? false}
                termName={termName}
                colors={colors}
                needsCourse={needsCourse}
                from={from}
                inputRef={inputRef}
              />
              <SectionHeader title="Filters" />
              <div className="px-4">
                <FilterFields
                  mustHaves={draft.mustHaves}
                  blockCount={blockCount}
                  counts={counts}
                  found={counts && done ? done.result.totalFound : null}
                  plans={cardPlans}
                  onChange={(mustHaves, filter, on) => {
                    chips({ mustHaves });
                    track("generate_filter_changed", { filter, on });
                  }}
                />
              </div>
              <div className="mt-4 px-4">{prefer}</div>
              {mine.kind === "error" ? (
                <InlineError
                  className="px-4 pt-4"
                  message={mine.message}
                  reload={mine.reload}
                  onRetry={runnable ? generate : undefined}
                  retryTooltip={
                    mine.reload ? undefined : "Generate schedules again"
                  }
                />
              ) : null}
              <div className="h-4" />
            </>
          )}
        </div>
      </PanelBody>
      {shared || showResults || (failed && !formReady) ? null : (
        <PanelFooter>
          <WithTooltip
            label={
              runnable
                ? "Try every combination of sections and rank them"
                : "Add a course first"
            }
          >
            <Button className="flex-1" disabled={!termId} onClick={generate}>
              Generate schedules
            </Button>
          </WithTooltip>
        </PanelFooter>
      )}
    </div>
  );
}
