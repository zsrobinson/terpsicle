import { useEffect, useMemo, useState } from "react";
import {
  PanelBody,
  PanelFacts,
  PanelHeader,
  PanelNote,
  SectionHeader,
} from "~/components/panel";
import {
  CourseRowsSkeleton,
  CoursesSkeleton,
} from "~/components/workbench/courses-skeleton";
import type { CourseCode, Problem, TermId } from "~/core/schema";
import { parseSectionKey } from "~/core/schema";
import { BlocksGroup } from "~/features/blocks/blocks-group";
import { SeatsFreshness } from "~/features/course-details/seats-freshness";
import { FourYearLine } from "~/features/plan-handoff/four-year-line";
import { openTab } from "~/features/schedule/actions";
import { useIsMobile } from "~/hooks/use-media-query";
import { useCatalog } from "~/state/catalog-store";
import { useCampus } from "~/state/data-hooks";
import {
  useActiveTerm,
  useCoursesKnown,
  useCreditsLabel,
  useCurrentPlan,
  usePlanProblemsState,
  useTermCatalog,
} from "~/state/hooks";
import { useUi } from "~/state/ui-store";
import { useSettled } from "~/ui/collapse";
import { Digits } from "~/ui/digits";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { AddRow, BookmarkRow, PlacedRow } from "./course-rows";
import { DraftLine, PlanHeading } from "./main-plan-line";
import { ScheduleMenu, useRename } from "./schedule-menu";

// The Courses tab (SPEC §3.2): the plan's courses with their sections and
// seats, and what's wrong where something is, then what's bookmarked, then
// the term's blocks. An empty plan's two ways to start are on the canvas.

export function CoursesPanel() {
  const current = useCurrentPlan();
  const catalog = useTermCatalog(current?.termId ?? null);
  const { term } = useActiveTerm();
  const credits = useCreditsLabel();
  const phone = useIsMobile();
  const { problems, checking } = usePlanProblemsState();
  const flagged = useMemo(() => problemsByCourse(problems), [problems]);
  // A row turns on its course: its title, its seats and what's wrong with it
  // come with the course's department, or when that can't load.
  const codes = useMemo(
    () => current?.plan.courses.map((c) => c.courseCode) ?? [],
    [current?.plan.courses],
  );
  const known = useCoursesKnown(current?.termId ?? null, codes) || !checking;
  // Walks wait for the campus's routes, and a tight one is a line on a row.
  const campus = useCampus(false).state;
  const drawn = useDrawn(
    current?.termId ?? null,
    known,
    campus === "ready" || campus === "error",
  );
  const catalogFailed = useCatalog((s) => s.termsState === "error");
  // A course added after the rows are drawn settles in (§5, row 2).
  const arrive = useSettled(current !== null && drawn);
  const rename = useRename(current);

  if (!current && catalogFailed) {
    // The canvas says what failed, with Try again; the panel doesn't
    // shimmer as if its courses were coming.
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <PanelHeader tool title="Courses" />
        <PanelNote>Your courses show here once the catalog loads.</PanelNote>
      </div>
    );
  }

  // The shape of what loads, where its rows will be (docs/RULES.md §1).
  if (!current) return <CoursesSkeleton />;

  const { plan, readOnly, colors, blocks } = current;
  const placed = plan.courses.filter((c) => c.sectionCode !== null);
  const bookmarked = plan.courses.filter((c) => c.sectionCode === null);
  const seats = catalog?.seats?.seats ?? null;
  const index = catalog?.index;
  // A phone's bar has room for a shared plan's pill alone, so the term it's
  // for is said here.
  const sharedTerm = current.source === "shared" && phone ? term?.name : null;
  const facts = [
    sharedTerm,
    ...(plan.courses.length === 0
      ? ["No courses yet"]
      : [
          // Credits first: nothing else on the page says them, so they're
          // never cut. What goes is the count of the rows under it, then the
          // end of the name, which the bar says too.
          credits,
          `${placed.length} ${placed.length === 1 ? "course" : "courses"}`,
        ]),
  ].filter((fact) => fact != null);
  // The counts roll as courses come and go (§5, row 3).
  const counts = facts.map((fact) => <Digits key={fact} text={fact} />);
  const menu =
    current.source === "own" ? (
      <ScheduleMenu
        current={current}
        onRename={rename.start}
        button={rename.button}
      />
    ) : undefined;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelHeader
        // A phone's bar has the schedule's name, and its mark when it's main.
        tool={phone && !rename.input}
        title={rename.input ?? <PlanHeading current={current} />}
        facts={rename.input ? undefined : counts}
        keep={sharedTerm ? 2 : 1}
        right={menu}
      />
      <PanelBody className="pt-2 pb-6 max-md:pt-1">
        {rename.input ? null : <PanelFacts facts={counts} right={menu} />}
        <DraftLine current={current} />
        {readOnly ? (
          <p className="px-4 pt-1 pb-2 text-muted text-xs">
            This schedule is read-only. Save a copy to change it.
          </p>
        ) : null}
        {placed.length > 0 && !drawn ? (
          <CourseRowsSkeleton rows={placed.length} />
        ) : (
          <>
            {/* One list for hover: the fill glides from row to row across
                the labels (~/ui/glide). */}
            <div className={GLIDE_GROUP}>
              <GlideFill />
              {placed.length > 0 ? (
                <ul aria-label={`Courses in ${plan.name}`} data-divided="">
                  {placed.map((entry) => (
                    <PlacedRow
                      key={entry.courseCode}
                      entry={entry}
                      termId={plan.termId}
                      index={index}
                      seats={seats}
                      color={colors[entry.courseCode] ?? "blue"}
                      problems={flagged.get(entry.courseCode)}
                      readOnly={readOnly}
                      arrive={arrive}
                    />
                  ))}
                </ul>
              ) : null}
              {readOnly ? null : (
                <AddRow onAdd={openSearch}>Add a course</AddRow>
              )}
              {placed.length > 0 ? (
                <div className="flex px-4 pt-1">
                  <SeatsFreshness termId={plan.termId} />
                </div>
              ) : null}
              {bookmarked.length > 0 ? (
                <>
                  <SectionHeader title="Bookmarked" count={bookmarked.length} />
                  <ul aria-label="Bookmarked">
                    {bookmarked.map((entry) => (
                      <BookmarkRow
                        key={entry.courseCode}
                        courseCode={entry.courseCode}
                        index={index}
                        readOnly={readOnly}
                        arrive={arrive}
                      />
                    ))}
                  </ul>
                </>
              ) : null}
            </div>
            {/* An empty plan's four-year courses are its first visit's
                button, on the canvas. */}
            {readOnly || plan.courses.length === 0 ? null : (
              <FourYearLine plan={plan} />
            )}
            <BlocksGroup blocks={blocks} readOnly={readOnly} />
          </>
        )}
      </PanelBody>
    </div>
  );
}

function openSearch() {
  openTab("search", "click");
  useUi.getState().requestFocus("search");
}

/** How long rows with their courses in wait for the campus's walks. */
const WALKS_CUTOFF_MS = 1500;

/**
 * Whether the term's rows may draw: once their courses are known and so are
 * their walks, so no row grows a line after it's on screen. Only the walks
 * have a cut-off, from when the courses are in: the rest of a row would be
 * blank without its course. Once drawn the rows stay, until another term's.
 */
function useDrawn(
  termId: TermId | null,
  courses: boolean,
  walks: boolean,
): boolean {
  // Everything in already (back from another product): drawn from the start.
  const [drawn, setDrawn] = useState(courses && walks ? termId : null);
  const ready = termId !== null && ((courses && walks) || drawn === termId);
  useEffect(() => {
    if (!termId || (!courses && !ready)) return;
    if (ready) {
      setDrawn(termId);
      return;
    }
    const cutoff = window.setTimeout(() => setDrawn(termId), WALKS_CUTOFF_MS);
    return () => window.clearTimeout(cutoff);
  }, [ready, courses, termId]);
  return ready;
}

/** Errors and warnings by the course they're about (a note isn't one). */
function problemsByCourse(
  problems: readonly Problem[],
): Map<CourseCode, Problem[]> {
  const out = new Map<CourseCode, Problem[]>();
  for (const p of problems) {
    if (p.severity === "info") continue;
    const courses = new Set<CourseCode>();
    for (const s of p.subjects) {
      if (s.kind === "course") courses.add(s.courseCode);
      if (s.kind === "section") {
        const parsed = parseSectionKey(s.sectionKey);
        if (parsed) courses.add(parsed.courseCode);
      }
    }
    for (const code of courses) out.set(code, [...(out.get(code) ?? []), p]);
  }
  return out;
}
