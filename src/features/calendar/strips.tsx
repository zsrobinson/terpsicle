import { cn } from "cn";
import type { ReactNode } from "react";
import { HintWords } from "~/components/workbench/canvas-hint";
import type { CourseCode, CourseColor, Plan } from "~/core/schema";
import type { NoTimesReason } from "~/core/time";
import { CourseColorPicker } from "~/features/courses/color-picker";
import {
  COARSE_POINTER,
  useMediaQuery,
  usePressWord,
} from "~/hooks/use-media-query";
import { Kbd } from "~/ui/kbd";
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";
import type { GhostSummary, PreviewDiffer, UntimedSection } from "./layout";

import { dotStyle, tintStyle } from "./tint";

// One-line hints above the grid. Nothing ever goes below it (SPEC §2).
// Each hint appears with a context (course details open, a plan previewed,
// the Search or Generate tab), in a card floating over the grid's top
// (~/components/workbench/canvas-hint): nothing the pointer does moves the
// grid.

const HINT_CLASS = "@container flex min-w-0 flex-1 items-center gap-2 text-xs";

/**
 * The Search tab, results in and none hovered yet: where the sections will
 * show, and how. Only for a pointer that hovers (./calendar).
 */
export function SearchHint() {
  return (
    <div className={HINT_CLASS}>
      <span
        aria-hidden="true"
        className={cn(
          "size-2 shrink-0 border border-hairline-strong",
          RADIUS.dot,
        )}
      />
      <HintWords
        className="text-muted"
        words="Hover a result to see its sections here."
        short="Hover a result to see it here."
      />
    </div>
  );
}

/** The Generate tab before any hover: where a result will show. */
export function GenerateHint() {
  const touch = useMediaQuery(COARSE_POINTER);
  return (
    <div className={HINT_CLASS}>
      <span
        aria-hidden="true"
        className={cn(
          "size-2 shrink-0 border border-hairline-strong",
          RADIUS.dot,
        )}
      />
      <HintWords
        className="text-muted"
        words={
          touch
            ? "Tap a schedule to see it here."
            : "Hover a schedule to see it here."
        }
        short={touch ? "Tap one to see it here." : "Hover one to see it here."}
      />
    </div>
  );
}

/**
 * A course whose sections can't be drawn: why, and nothing to press on the
 * week. Its row in the list says it too, with the button that adds it.
 */
function NoTimesWords({
  code,
  reason,
}: {
  code: ReactNode;
  reason: NoTimesReason;
}) {
  switch (reason) {
    case "contact-department":
      return (
        <>
          {code} has no set times. Testudo says “Contact department or
          instructor for details.”
        </>
      );
    case "online":
      return <>{code} is online, with no set times.</>;
    case "times-tba":
      return <>{code} has no set times yet.</>;
  }
}

/**
 * While a course's sections show as ghosts: what's happening and the keys,
 * in the prototype's words. The dot is the course's color picker.
 */
export function GhostHint({
  ghost,
  interactive,
  readOnly,
  color,
}: {
  ghost: GhostSummary;
  /** The course is open in the sidebar (not a search hover): ghosts can be clicked. */
  interactive: boolean;
  readOnly: boolean;
  color: CourseColor;
}) {
  // A course with nothing to pick from (one section, already placed, or none
  // listed) gets no "click one to switch" and no keys that do nothing.
  const others = ghost.sectionCount - (ghost.placedCode ? 1 : 0);
  // With one section there's nothing to step through, placed or not.
  const choosing =
    interactive &&
    !readOnly &&
    others > 0 &&
    ghost.sectionCount > 1 &&
    !ghost.noTimes;
  // A phone's reader taps.
  const press = usePressWord();
  const code = <span className="ident font-semibold">{ghost.courseCode}</span>;
  return (
    <div className={HINT_CLASS}>
      {interactive && !readOnly ? (
        <CourseColorPicker courseCode={ghost.courseCode} color={color} />
      ) : (
        <span
          aria-hidden="true"
          className={cn("size-2 shrink-0", RADIUS.dot)}
          style={dotStyle(color)}
        />
      )}
      <HintWords
        words={
          <>
            {ghost.sectionCount === 0 ? (
              <>{code} has no sections listed this term.</>
            ) : ghost.noTimes ? (
              <NoTimesWords code={code} reason={ghost.noTimes} />
            ) : others === 0 ? (
              <>{code} has no other sections.</>
            ) : ghost.sectionCount === 1 ? (
              <>
                Showing {code}'s only section.{" "}
                {interactive
                  ? readOnly
                    ? "Save a copy to add it."
                    : `${press} it to add it.`
                  : "Open it to add it."}
              </>
            ) : (
              <>
                Showing every section of {code}.{" "}
                {interactive
                  ? readOnly
                    ? "Save a copy to change sections."
                    : // Not in the plan yet: a click adds it, as each row's +.
                      ghost.placedCode
                      ? `${press} one to switch.`
                      : `${press} one to add it.`
                  : "Open it to pick one."}
              </>
            )}
            {/* Gives way first on a narrow calendar (a tablet with the
                sidebar open): the list beside it has every section anyway. */}
            {ghost.overflow > 0 ? (
              <span className="hidden text-muted @xl:inline">
                {" "}
                {ghost.overflow} more with other times are in the list.
              </span>
            ) : null}
          </>
        }
        // The same advice, for a calendar too narrow for it on one line
        // (768px, a phone).
        short={
          ghost.sectionCount === 0 ? (
            <>{code}: no sections this term</>
          ) : ghost.noTimes ? (
            <>{code} has no set times.</>
          ) : others === 0 ? (
            <>{code} has no other sections.</>
          ) : ghost.sectionCount === 1 ? (
            <>
              {code}'s only section ·{" "}
              {interactive
                ? readOnly
                  ? "save a copy to add it"
                  : `${press.toLowerCase()} it to add it`
                : "open it to add it"}
            </>
          ) : (
            <>
              Every section of {code} ·{" "}
              {interactive
                ? readOnly
                  ? "save a copy to switch"
                  : ghost.placedCode
                    ? `${press.toLowerCase()} one to switch`
                    : `${press.toLowerCase()} one to add it`
                : "open it to pick one"}
            </>
          )
        }
        // Fewer still, for a 320px phone ("Every section
        // of CMSC351 · click one …"): the code and what a tap does.
        shortest={
          ghost.sectionCount === 0 ? (
            <>{code}: no sections</>
          ) : ghost.noTimes ? (
            <>{code}: no set times</>
          ) : others === 0 ? (
            <>{code}: no other sections</>
          ) : (
            <>
              {code} ·{" "}
              {interactive
                ? readOnly
                  ? "save a copy"
                  : `${press.toLowerCase()} ${ghost.sectionCount === 1 ? "it to add it" : ghost.placedCode ? "one to switch" : "one to add it"}`
                : "open it"}
            </>
          )
        }
      />
      {/* The keys, when the words leave them room: beside "18 more …" they
          cut the sentence off, and every row's tooltip has ↵ anyway. */}
      {choosing && ghost.overflow === 0 ? (
        <span className="ml-auto hidden shrink-0 items-center gap-1 text-muted @2xl:flex">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd> preview <Kbd>↵</Kbd>{" "}
          {ghost.placedCode ? "switch" : "add"} <Kbd>esc</Kbd> done
        </span>
      ) : null}
    </div>
  );
}

/** While a generated plan is previewed (SPEC §3.9), in the prototype's words. */
export function PreviewHint({
  label,
  planName,
  differ,
}: {
  label: string;
  planName: string;
  /** How much of it isn't in the open schedule; only "some" is outlined. */
  differ: PreviewDiffer;
}) {
  return (
    <div className={HINT_CLASS}>
      <HintWords
        words={
          <>
            <span className="font-medium">Previewing {label}.</span>{" "}
            <span className="text-muted">
              {differ === "some"
                ? `Outlined classes are changes from ${planName}.`
                : differ === "most"
                  ? `Most classes differ from ${planName}.`
                  : differ === "fewer"
                    ? `The same as ${planName}, with fewer classes.`
                    : `The same sections as ${planName}.`}
            </span>
          </>
        }
        short={<span className="font-medium">Previewing {label}.</span>}
      />
    </div>
  );
}

/** Matches course details' "Contact the department for times". */
const UNTIMED_WORDS: Record<UntimedSection["reason"], string> = {
  "contact-department": "contact the department",
  online: "online",
  "times-tba": "times TBA",
};

/** The strip's height on one line (`min-h-8`). */
export const UNTIMED_STRIP_HEIGHT = 32;

/**
 * Whether the plan's own snapshots say the strip will show: a placed
 * section saved with no set time. Known before the catalog is in, so the
 * week takes the strip's room from its first frame.
 */
export function untimedInSnapshots(plan: Pick<Plan, "courses">): boolean {
  return plan.courses.some(
    (c) =>
      c.sectionCode !== null &&
      Boolean(c.snapshot) &&
      !c.snapshot?.meetings.some((m) => m.timed),
  );
}

/** "No set time: ENGL393 0312 · online" (SPEC §3.3). */
export function UntimedStrip({
  sections,
  onOpen,
}: {
  sections: readonly UntimedSection[];
  onOpen: (courseCode: CourseCode) => void;
}) {
  if (sections.length === 0) return null;
  return (
    <div className="flex min-h-8 shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-hairline border-b px-3 py-1 text-muted text-xs">
      <span>No set time:</span>
      {sections.map((s) => (
        <WithTooltip
          key={s.sectionKey}
          label={`See ${s.courseCode}'s sections`}
        >
          <button
            type="button"
            onClick={() => onOpen(s.courseCode)}
            className={cn(
              "border px-1.5 py-0.5 ident font-medium",
              RADIUS.control,
            )}
            style={tintStyle(s.color)}
          >
            {s.courseCode} {s.sectionCode} ·{" "}
            <span className="font-sans font-normal">
              {UNTIMED_WORDS[s.reason]}
            </span>
          </button>
        </WithTooltip>
      ))}
    </div>
  );
}
