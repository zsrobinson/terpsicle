import { cn } from "cn";
import type { CourseCode, CourseColor } from "~/core/schema";
import { CourseColorPicker } from "~/features/courses/color-picker";
import {
  COARSE_POINTER,
  useMediaQuery,
  usePressWord,
} from "~/hooks/use-media-query";
import { Kbd } from "~/ui/kbd";
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";
import type { GhostSummary, UntimedSection } from "./layout";

import { dotStyle, tintStyle } from "./tint";

// One-line hints above the grid. Nothing ever goes below it (SPEC §2).
// Each hint appears with a context (course details open, a plan previewed,
// the Search or Generate tab), in a card floating over the grid's top
// (~/components/workbench/canvas-hint): nothing the pointer does moves the
// grid.

const HINT_CLASS = "@container flex min-w-0 flex-1 items-center gap-2 text-xs";

/**
 * A hint's words: one line where the calendar is wide enough for them
 * (from 1024px); up to two below, where one line cut them short (768px,
 * review round 7's own pass), and on a phone, whose bar is taller.
 */
const HINT_WORDS =
  "line-clamp-2 leading-snug lg:line-clamp-none lg:truncate lg:leading-normal";

/** The Search tab before any hover: where the sections will show, and how. */
export function SearchHint() {
  // A tap opens the result instead of hovering it (#48).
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
      <span className="truncate text-muted">
        {touch
          ? "Tap a result to see its sections here."
          : "Hover a result to see its sections here."}
      </span>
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
      <span className="truncate text-muted">
        {touch
          ? "Tap a schedule to see it here."
          : "Hover a schedule to see it here."}
      </span>
    </div>
  );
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
    interactive && !readOnly && others > 0 && ghost.sectionCount > 1;
  // A phone's reader taps (QA S12).
  const press = usePressWord();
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
      <span className={HINT_WORDS}>
        {ghost.sectionCount === 0 ? (
          <>
            <span className="ident font-semibold">{ghost.courseCode}</span> has
            no sections listed this term.
          </>
        ) : others === 0 ? (
          <>
            <span className="ident font-semibold">{ghost.courseCode}</span> has
            no other sections.
          </>
        ) : ghost.sectionCount === 1 ? (
          <>
            Showing{" "}
            <span className="ident font-semibold">{ghost.courseCode}</span>
            's only section.{" "}
            {interactive
              ? readOnly
                ? "Save a copy to add it."
                : `${press} it to add it.`
              : "Open it to add it."}
          </>
        ) : (
          <>
            Showing every section of{" "}
            <span className="ident font-semibold">{ghost.courseCode}</span>.{" "}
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
        {/* Gives way first on a narrow calendar (a tablet with the sidebar
            open): the list beside it has every section anyway. */}
        {ghost.overflow > 0 ? (
          <span className="hidden text-muted @xl:inline">
            {" "}
            {ghost.overflow} more with other times are in the list.
          </span>
        ) : null}
      </span>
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
}: {
  label: string;
  planName: string;
}) {
  return (
    <div className={HINT_CLASS}>
      <span className={HINT_WORDS}>
        <span className="font-medium">Previewing {label}.</span>{" "}
        <span className="text-muted">
          Outlined classes are changes from {planName}.
        </span>
      </span>
    </div>
  );
}

/** Matches course details' "Contact the department for times". */
const UNTIMED_WORDS: Record<UntimedSection["reason"], string> = {
  "contact-department": "contact the department",
  online: "online",
  "times-tba": "times TBA",
};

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
