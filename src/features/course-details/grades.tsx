import { cn } from "cn";
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import {
  type GradeBar,
  type GradeSegment,
  gradeBars,
  gradeSentence,
  gradeSummary,
} from "~/core/grades";
import type {
  Course,
  GradeRecord,
  InstructorSlug,
  PlanetTerpDept,
} from "~/core/schema";
import {
  ActionMenu,
  ActionMenuRadioGroup,
  ActionMenuRadioItem,
} from "~/ui/action-menu";
import { InlineError } from "~/ui/inline-error";
import { RADIUS } from "~/ui/radius";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import { courseInstructors, instructorFor } from "./planetterp";

// Grades (SPEC §3.4), the last section of course details: the sentence
// first ("64% got an A or B · average GPA 2.93"), then PlanetTerp-style
// bars: A, B, C, D, F, W and Other, each letter split into +, plain and −.
// Words before charts (DESIGN §5).

const BAR_HEIGHT = 112;

/** Darker for +, lighter for −, named in the legend under the bars. */
const SHADE: Record<GradeSegment["modifier"], string> = {
  "+": "bg-fg/80",
  "": "bg-fg/55",
  "−": "bg-fg/30",
};

/** The course's grades: the sentence, then bars, for everyone or one instructor. */
export function Grades({
  course,
  planetTerp,
  loading,
  failed = false,
  onRetry,
  stale = false,
}: {
  course: Pick<Course, "code"> & Partial<Pick<Course, "sections">>;
  planetTerp: PlanetTerpDept | null;
  loading: boolean;
  /** The department's PlanetTerp file didn't load: say so, not "no grades". */
  failed?: boolean;
  /**
   * Asks for the file again. The caller's: this file is in Reviews' pages
   * too (`GradesBlock`), which don't load the scheduler's stores.
   */
  onRetry?: () => void;
  /** The server publishes a newer format than this tab reads: offer Reload. */
  stale?: boolean;
}) {
  const grades = planetTerp?.courses[course.code];
  const [who, setWho] = useState<InstructorSlug | "all">("all");

  if (loading)
    return (
      <div className="space-y-2">
        <Skeleton className="h-3 w-3/4" />
        <Skeleton className="h-28 w-full" />
      </div>
    );
  if (failed && !planetTerp)
    return (
      <InlineError
        className="py-0"
        message={
          stale
            ? "Terpsicle has been updated since this page opened. Reload to see PlanetTerp's grades."
            : "Couldn't load grades from PlanetTerp. Check your connection and try again."
        }
        onRetry={onRetry}
        reload={stale}
        retryTooltip={stale ? undefined : "Load PlanetTerp's grades again"}
      />
    );
  if (!grades?.all)
    return (
      <p className="text-xs text-muted">
        PlanetTerp has no grades for {course.code} yet.
      </p>
    );

  // This term's instructors first: they're the ones you can pick. Everyone
  // else PlanetTerp remembers goes in "Past instructors".
  const teaching = new Set(
    courseInstructors(course).flatMap((name) => {
      const pt = instructorFor(planetTerp, name);
      return pt ? [pt.slug] : [];
    }),
  );
  const people = Object.entries(grades.byInstructor)
    .map(([slug, record]) => ({
      slug,
      name: planetTerp?.instructors[slug]?.name ?? slug,
      record,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const current = people.filter((p) => teaching.has(p.slug));
  const past = people.filter((p) => !teaching.has(p.slug));
  const record: GradeRecord =
    who === "all" ? grades.all : (grades.byInstructor[who] ?? grades.all);
  const summary = gradeSummary(record.counts);
  const sentence = gradeSentence(summary);

  return (
    <div>
      {people.length > 1 ? (
        <div
          className="-mx-1 mb-3 flex flex-wrap gap-1 px-1"
          role="radiogroup"
          aria-label="Whose grades"
        >
          <WhoChip
            label="All instructors"
            on={who === "all"}
            onPick={() => setWho("all")}
          />
          {/* A few of this term's are chips; a course with many (ENGL101
              has dozens) puts them in a menu, as the past ones are. */}
          {current.length <= MAX_WHO_CHIPS ? (
            current.map((p) => (
              <WhoChip
                key={p.slug}
                label={p.name}
                on={who === p.slug}
                onPick={() => setWho(p.slug)}
              />
            ))
          ) : (
            <WhoMenu
              label={`This term's ${current.length}`}
              tooltip="Instructors teaching it this term"
              people={current}
              picked={who}
              onPick={setWho}
            />
          )}
          {past.length > 0 ? (
            <WhoMenu
              label="Past instructors"
              tooltip="Instructors who taught it before this term"
              people={past}
              picked={who}
              onPick={setWho}
            />
          ) : null}
        </div>
      ) : null}
      {sentence ? (
        <p className="tnum text-sm">
          <span className="font-semibold">{sentence.split(" · ")[0]}</span>
          <span className="text-muted"> · {sentence.split(" · ")[1]}</span>
        </p>
      ) : null}
      <Bars bars={gradeBars(record.counts)} />
      <p className="mt-2 text-xs text-faint">
        {summary.students.toLocaleString()} students over {record.semesters}{" "}
        semester{record.semesters === 1 ? "" : "s"}, from PlanetTerp.
      </p>
    </div>
  );
}

/** This term's instructors shown as chips; more go in a menu. */
const MAX_WHO_CHIPS = 4;

/** A menu of instructors, naming the one picked from it. */
function WhoMenu({
  label,
  tooltip,
  people,
  picked,
  onPick,
}: {
  label: string;
  tooltip: string;
  people: readonly { slug: string; name: string }[];
  picked: InstructorSlug | "all";
  onPick: (slug: InstructorSlug) => void;
}) {
  const chosen = people.find((p) => p.slug === picked);
  return (
    <ActionMenu
      title={label}
      tooltip={tooltip}
      className="max-h-72"
      trigger={
        <button
          type="button"
          className={cn(
            "flex h-7 shrink-0 items-center gap-1 px-2.5 text-xs transition-colors",
            RADIUS.control,
            chosen
              ? "bg-hover font-medium"
              : "text-muted hover:text-fg data-popup-open:text-fg",
          )}
        >
          {chosen ? chosen.name : label}
          <ChevronDown size={12} aria-hidden="true" />
        </button>
      }
    >
      <ActionMenuRadioGroup
        value={chosen?.slug ?? ""}
        onValueChange={(slug) => onPick(slug as InstructorSlug)}
      >
        {people.map((p) => (
          <ActionMenuRadioItem key={p.slug} value={p.slug}>
            {p.name}
          </ActionMenuRadioItem>
        ))}
      </ActionMenuRadioGroup>
    </ActionMenu>
  );
}

function WhoChip({
  label,
  on,
  onPick,
}: {
  label: string;
  on: boolean;
  onPick: () => void;
}) {
  return (
    <WithTooltip label={on ? `Showing ${label}` : `Show ${label}`}>
      {/* biome-ignore lint/a11y/useSemanticElements: a chip row, not a form */}
      <button
        type="button"
        role="radio"
        aria-checked={on}
        onClick={onPick}
        className={cn(
          "h-7 shrink-0 px-2.5 text-xs transition-colors",
          RADIUS.control,
          on ? "bg-hover font-medium" : "text-muted hover:text-fg",
        )}
      >
        {label}
      </button>
    </WithTooltip>
  );
}

function pct(share: number): string {
  const p = share * 100;
  return p > 0 && p < 1 ? "<1%" : `${Math.round(p)}%`;
}

export function Bars({ bars }: { bars: readonly GradeBar[] }) {
  const tallest = Math.max(...bars.map((b) => b.share), 0.0001);
  return (
    <>
      <div
        className="mt-3 grid grid-cols-7 items-end gap-2"
        role="img"
        aria-label={bars.map((b) => `${b.letter} ${pct(b.share)}`).join(", ")}
        data-testid="grade-bars"
      >
        {bars.map((bar) => (
          <div key={bar.letter} className="flex flex-col items-center gap-1">
            <span className="tnum text-xs text-muted">{pct(bar.share)}</span>
            <div
              className={cn(
                "flex w-full flex-col justify-end overflow-hidden bg-hover",
                RADIUS.mark,
              )}
              style={{ height: BAR_HEIGHT }}
            >
              {bar.segments.map((segment) =>
                segment.count > 0 ? (
                  <WithTooltip
                    key={segment.key}
                    // The share is of everyone, not of the bar: an A at 26%
                    // under an A bar at 50% would otherwise read as a mistake.
                    label={`${segment.key}: ${segment.count.toLocaleString()} student${segment.count === 1 ? "" : "s"} · ${pct(segment.share)} of all grades`}
                  >
                    <div
                      data-grade={segment.key}
                      className={cn(
                        // Hovered, a keyline in the text's color inside the
                        // segment: fading it toward the track muddied its
                        // shade (the owner, 2026-12-07).
                        "forced-fill w-full outline-fg outline-offset-[-2px] hover:outline-2",
                        bar.letter === "W" || bar.letter === "Other"
                          ? "bg-fg/20"
                          : SHADE[segment.modifier],
                      )}
                      style={{
                        height: (segment.share / tallest) * BAR_HEIGHT,
                      }}
                    />
                  </WithTooltip>
                ) : null,
              )}
            </div>
            <span className="font-medium ident text-xs">{bar.letter}</span>
          </div>
        ))}
      </div>
      <ShadeLegend />
    </>
  );
}

/** What the three shades of a letter's bar mean. */
function ShadeLegend() {
  // Words, not "A+, B+…": an ellipsis in a legend reads as text cut off.
  const keys = [
    { modifier: "+", words: "Plus" },
    { modifier: "", words: "Straight" },
    { modifier: "−", words: "Minus" },
  ] as const;
  return (
    <ul
      aria-label="Shades"
      className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-muted text-xs"
    >
      {keys.map(({ modifier, words }) => (
        <li key={modifier} className="flex items-center gap-1">
          <span
            aria-hidden="true"
            className={cn("forced-fill size-2.5", SHADE[modifier])}
          />
          <span className="tnum">{words}</span>
        </li>
      ))}
    </ul>
  );
}
