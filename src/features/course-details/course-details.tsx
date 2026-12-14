import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { PanelBody, SectionHeader } from "~/components/panel";
import { gradesSourceWords } from "~/core/grades";
import {
  type CourseCode,
  type CourseDetailsTab,
  type PlanetTerpDept,
  type PlanetTerpSource,
  planetTerpCourseUrl,
  type TermId,
  testudoCourseUrl,
} from "~/core/schema";
import type { SeatsMap } from "~/core/seats";
import { track } from "~/lib/analytics";
import { OutsideLink } from "~/ui/outside-link";
import { WithTooltip } from "~/ui/tooltip";
import { CourseFacts } from "./facts";
import { Grades } from "./grades";
import { type DetailsCourse, DetailsHeader } from "./header";
import type { CourseOffering } from "./offering";

// Course details (docs/PRODUCT-MODEL.md §2.6; SPEC §3.4): a course opens in
// the panel of the workbench that can act on it, and this is that panel in
// both, Schedule's drill-in (./schedule-course.tsx) and Four-year's
// (features/four-year/course-panel.tsx). One scroll, no tabs: the header
// with the product's one action, the facts card, what could rule it out
// and the description; then the product's own part (Schedule's sections,
// Four-year's who taught it); then PlanetTerp's grades; then the ways out.
// It reads no store, so Four-year can show it without the scheduler's.

/** A department's PlanetTerp file, as the product on screen read it. */
export interface PlanetTerpRead {
  data: PlanetTerpDept | null;
  state: "idle" | "loading" | "ready" | "error";
  source: PlanetTerpSource | null;
  retry: () => void;
}

/** What the product's own part can ask of the panel. */
export interface DetailsApi {
  /** Scrolls Grades into view (the Sections bar's "Grades ↓"). */
  jumpToGrades: () => void;
}

export function CourseDetails({
  course,
  termId,
  offering,
  planetTerp,
  seats,
  stale = false,
  mark,
  action,
  aside,
  seatsFoot,
  strip = false,
  jumpTo = null,
  onOpenCourse,
  children,
  wrapFacts = (facts) => facts,
  wrapGrades = (grades) => grades,
}: {
  course: DetailsCourse;
  /** The term the facts are from: Testudo's page for it is a way out. */
  termId: TermId | null;
  offering: CourseOffering | null;
  planetTerp: PlanetTerpRead;
  seats: SeatsMap | null;
  /** The server publishes a newer format than this tab reads. */
  stale?: boolean;
  mark?: ReactNode;
  action?: ReactNode;
  aside?: ReactNode;
  /** The facts card's foot: when its seat counts are from. */
  seatsFoot?: ReactNode;
  /** The offering strip whenever there's history (Four-year). */
  strip?: boolean;
  /** A link's jump on arrival: grades scrolls to Grades, about opens it. */
  jumpTo?: CourseDetailsTab | null;
  onOpenCourse: (code: CourseCode) => void;
  children: (api: DetailsApi) => ReactNode;
  /**
   * Where the facts card or the Grades section may stand in for itself
   * (Plan's course details: a section that arrives after the panel is
   * drawn waits behind one line until it's asked for).
   */
  wrapFacts?: (facts: ReactNode) => ReactNode;
  wrapGrades?: (grades: ReactNode) => ReactNode;
}) {
  const ptLoading =
    planetTerp.state === "loading" || planetTerp.state === "idle";
  const gradesRef = useRef<HTMLElement>(null);
  const [aboutOpen, setAboutOpen] = useState(jumpTo === "about");

  // Stable, so 92 memoized rows don't all re-render when one thing changes.
  const jumpToGrades = useCallback(() => {
    track("course_details_tab", { tab: "grades" });
    // CSS can't stop a scripted smooth scroll: ask (WCAG 2.3.3).
    const still = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    gradesRef.current?.scrollIntoView?.({
      block: "start",
      behavior: still ? "auto" : "smooth",
    });
  }, []);

  // Honor a link's jump once, on arrival: it can land a moment after the
  // panel does (a first entry's view is settled in an effect).
  const jumped = useRef(false);
  useEffect(() => {
    if (jumped.current || (jumpTo !== "grades" && jumpTo !== "about")) return;
    jumped.current = true;
    if (jumpTo === "about") setAboutOpen(true);
    else gradesRef.current?.scrollIntoView?.({ block: "start" });
  }, [jumpTo]);

  return (
    <PanelBody>
      <DetailsHeader
        course={course}
        mark={mark}
        action={action}
        aside={aside}
        facts={wrapFacts(
          <CourseFacts
            course={course}
            offering={offering}
            planetTerp={planetTerp.data}
            ptLoading={ptLoading}
            seats={seats}
            foot={seatsFoot}
            strip={strip}
          />,
        )}
        aboutOpen={aboutOpen}
        onAbout={(open) => {
          if (open) track("course_details_tab", { tab: "about" });
          setAboutOpen(open);
        }}
        onOpenCourse={onOpenCourse}
      />
      {children({ jumpToGrades })}
      {wrapGrades(
        <section
          ref={gradesRef}
          aria-label="Grades"
          className="scroll-mt-0"
          data-testid="grades"
        >
          <SectionHeader
            sticky
            title="Grades"
            count={gradesSourceWords(planetTerp.source?.gradesThrough ?? null)}
          />
          <div className="px-4 pt-3">
            <Grades
              course={course}
              planetTerp={planetTerp.data}
              loading={ptLoading}
              failed={planetTerp.state === "error"}
              onRetry={planetTerp.retry}
              stale={stale}
            />
          </div>
        </section>,
      )}
      <WaysOut code={course.code} termId={termId} />
    </PanelBody>
  );
}

/**
 * Where else to read about it (§2.6, item 7): Testudo's own page, the
 * source of everything above, and PlanetTerp's, where its reviews are.
 */
function WaysOut({
  code,
  termId,
}: {
  code: CourseCode;
  termId: TermId | null;
}) {
  const link =
    "text-xs text-muted underline underline-offset-2 hover:text-fg max-md:min-h-11 inline-flex items-center";
  return (
    <p
      className="flex flex-wrap items-center gap-x-4 px-4 pt-4 pb-6"
      data-testid="course-ways-out"
    >
      {termId ? (
        <WithTooltip
          label={`${code} in Testudo's Schedule of Classes, in a new tab`}
        >
          <OutsideLink href={testudoCourseUrl(termId, code)} className={link}>
            On Testudo
          </OutsideLink>
        </WithTooltip>
      ) : null}
      <WithTooltip
        label={`${code}'s reviews and grades on PlanetTerp, in a new tab`}
      >
        <OutsideLink href={planetTerpCourseUrl(code)} className={link}>
          On PlanetTerp
        </OutsideLink>
      </WithTooltip>
    </p>
  );
}
