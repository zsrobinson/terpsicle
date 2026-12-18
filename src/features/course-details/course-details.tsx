import {
  type ReactNode,
  useCallback,
  useDeferredValue,
  useEffect,
  useRef,
  useState,
} from "react";
import { PanelBody, SectionHeader } from "~/components/panel";
import { termLabel } from "~/core/catalog/terms";
import {
  type CourseCode,
  type CourseDetailsTab,
  type PlanetTerpDept,
  type PlanetTerpSource,
  planetTerpCourseUrl,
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
// both, Schedule's drill-in (./schedule-course.tsx) and Plan's
// (features/four-year/course-panel.tsx). One scroll, no tabs: the header,
// then the product's own part (Schedule's sections, Plan's who taught it),
// then PlanetTerp's grades. It reads no store, so Plan can show it without
// the scheduler's.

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
  /** The rest of the panel is drawn, not only its first frame. */
  rest: boolean;
  /** All of it is drawn at once: a jump down it has to land. */
  whole: boolean;
}

export function CourseDetails({
  course,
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
  offering: CourseOffering | null;
  planetTerp: PlanetTerpRead;
  seats: SeatsMap | null;
  /** The server publishes a newer format than this tab reads. */
  stale?: boolean;
  mark?: ReactNode;
  action?: ReactNode;
  aside?: ReactNode;
  /** The line under the facts: when Testudo's are from, and its page. */
  seatsFoot?: ReactNode;
  /** The offering strip whenever there's history (Plan). */
  strip?: boolean;
  /** A link's jump on arrival: grades scrolls to Grades, about opens the description. */
  jumpTo?: CourseDetailsTab | null;
  onOpenCourse: (code: CourseCode) => void;
  children: (api: DetailsApi) => ReactNode;
  /**
   * Where the facts or the Grades section may stand in for itself
   * (Plan's course details: a section that arrives after the panel is
   * drawn waits behind one line until it's asked for).
   */
  wrapFacts?: (facts: ReactNode) => ReactNode;
  wrapGrades?: (grades: ReactNode) => ReactNode;
}) {
  const ptLoading =
    planetTerp.state === "loading" || planetTerp.state === "idle";
  // The title and facts draw first, with the first few sections; the rest
  // of the panel follows in a render a tap interrupts, all of it under what's
  // there (schedule/README.md, "Speed"). A link's jump needs it all to land.
  const settled = useDeferredValue(true, Boolean(jumpTo));
  // "Grades ↓", counted: a click before the rest is in draws it all first.
  const [asked, setAsked] = useState(0);
  const rest = settled || asked > 0;
  const whole = jumpTo !== null || asked > 0;
  const gradesRef = useRef<HTMLElement>(null);
  const [aboutOpen, setAboutOpen] = useState(jumpTo === "about");

  // Stable, so 92 memoized rows don't all re-render when one thing changes.
  const jumpToGrades = useCallback(() => {
    track("course_details_tab", { tab: "grades" });
    setAsked((n) => n + 1);
  }, []);
  useEffect(() => {
    if (asked === 0) return;
    // CSS can't stop a scripted smooth scroll: ask (WCAG 2.3.3).
    const still = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    gradesRef.current?.scrollIntoView?.({
      block: "start",
      behavior: still ? "auto" : "smooth",
    });
  }, [asked]);

  // Honor a link's jump once, on arrival: it can land a moment after the
  // panel does (a first entry's view is settled in an effect).
  const jumped = useRef(false);
  useEffect(() => {
    if (!rest || jumped.current) return;
    if (jumpTo !== "grades" && jumpTo !== "about") return;
    jumped.current = true;
    if (jumpTo === "about") setAboutOpen(true);
    else gradesRef.current?.scrollIntoView?.({ block: "start" });
  }, [jumpTo, rest]);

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
            ptFailed={planetTerp.state === "error" && !planetTerp.data}
            seats={seats}
            foot={seatsFoot}
            strip={strip}
            onOpenCourse={onOpenCourse}
          />,
        )}
        aboutOpen={aboutOpen}
        onAbout={(open) => {
          if (open) track("course_details_tab", { tab: "about" });
          setAboutOpen(open);
        }}
      />
      {children({ jumpToGrades, rest, whole })}
      {rest
        ? wrapGrades(
            <section
              ref={gradesRef}
              aria-label="Grades"
              className="scroll-mt-0"
              data-testid="grades"
            >
              <SectionHeader
                sticky
                title="Grades"
                count={
                  planetTerp.source?.gradesThrough
                    ? `through ${termLabel(planetTerp.source.gradesThrough)}`
                    : undefined
                }
                right={
                  <WithTooltip label={`${course.code}'s reviews and grades`}>
                    <OutsideLink
                      href={planetTerpCourseUrl(course.code)}
                      className="text-muted text-xs underline decoration-hairline-strong underline-offset-4 transition-colors hover:text-fg max-md:min-h-11"
                    >
                      PlanetTerp
                    </OutsideLink>
                  </WithTooltip>
                }
              />
              <div className="px-4 pt-2 pb-6">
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
          )
        : null}
    </PanelBody>
  );
}
