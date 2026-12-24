import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { cn } from "cn";
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { termLabel } from "~/core/catalog/terms";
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
import { CHIP_ROWS, Chip } from "~/ui/chip";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { InlineError } from "~/ui/inline-error";
import { RADIUS } from "~/ui/radius";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import { courseInstructors, instructorFor } from "./planetterp";

// Grades (SPEC §3.4), the last section of course details: the sentence
// first ("64% of letter grades were A or B · average GPA 2.93"), then PlanetTerp-style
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
        {/* As tall as the bars, their letters and the lines under them, so
            nothing moves, and a jump over them has room to land. */}
        <Skeleton className="h-61 w-full" />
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
  // What a chip can show: everyone, and this term's few as chips.
  const chipped = new Set<string>([
    "all",
    ...(current.length <= MAX_WHO_CHIPS ? current.map((p) => p.slug) : []),
  ]);
  const record: GradeRecord =
    who === "all" ? grades.all : (grades.byInstructor[who] ?? grades.all);
  const summary = gradeSummary(record.counts);
  const sentence = gradeSentence(summary);
  // Whose grades these are, when they're one instructor's: a menu's chip
  // keeps its own words (RULES §1), so the line under the bars names them.
  const shown =
    who === "all" ? null : (people.find((p) => p.slug === who)?.name ?? null);

  return (
    <div>
      {people.length > 1 ? (
        // One pick-one group of chips (docs/RULES.md §7), and one gliding
        // fill for hover across them and the menus' chips (RULES §8). No
        // tooltips: a chip's words are whole, and a tooltip over them
        // covered the Grades header (RULES §7).
        <RadioGroup
          aria-label="Whose grades"
          // An instructor picked from a menu is no chip's: every chip off.
          value={chipped.has(who) ? who : null}
          onValueChange={(next) => setWho(next as InstructorSlug | "all")}
          className={cn(
            GLIDE_GROUP,
            "-mx-1 mb-3 flex flex-wrap gap-x-1 px-1",
            CHIP_ROWS,
          )}
        >
          <GlideFill />
          <Radio.Root
            value="all"
            nativeButton
            render={<Chip on={who === "all"} />}
          >
            All instructors
          </Radio.Root>
          {/* A few of this term's are chips; a course with many (ENGL101
              has dozens) puts them in a menu, as the past ones are. */}
          {current.length <= MAX_WHO_CHIPS ? (
            current.map((p) => (
              <Radio.Root
                key={p.slug}
                value={p.slug}
                nativeButton
                render={<Chip on={who === p.slug} />}
              >
                {p.name}
              </Radio.Root>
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
        </RadioGroup>
      ) : null}
      {sentence ? (
        <p className="tnum text-sm">
          <span className="font-semibold">{sentence.split(" · ")[0]}</span>
          <span className="text-muted">
            {" · "}
            <span className="whitespace-nowrap">
              {sentence.split(" · ")[1]}
            </span>
          </span>
        </p>
      ) : null}
      <Bars bars={gradeBars(record.counts)} />
      <p className="mt-2 text-xs text-faint">
        {shown ? `${shown}: ` : ""}
        {summary.students.toLocaleString("en-US")} students over{" "}
        {record.semesters} semester{record.semesters === 1 ? "" : "s"}
        {/* The section's title says how far the whole course's go; one
            person's can end years before. */}
        {who !== "all" ? `, last in ${termLabel(record.latestTermId)}` : ""}.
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
        // Its words stay put whoever is picked (docs/RULES.md §1): the
        // check and its name say an instructor from it is shown.
        <Chip
          on={chosen !== undefined}
          aria-label={chosen ? `${label}: ${chosen.name}` : label}
        >
          {label}
          <ChevronDown data-icon="inline-end" aria-hidden="true" />
        </Chip>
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
                    label={`${segment.key}: ${segment.count.toLocaleString("en-US")} student${segment.count === 1 ? "" : "s"} · ${pct(segment.share)} of all grades`}
                  >
                    <div
                      data-grade={segment.key}
                      className={cn(
                        // Hovered, a keyline in the text's color inside the
                        // segment: fading it toward the track would muddy its
                        // shade.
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
