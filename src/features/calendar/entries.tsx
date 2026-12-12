import { cn } from "cn";
import { Bell, CircleCheck, Undo2 } from "lucide-react";
import { type CSSProperties, useRef, useState } from "react";
import { messageToText } from "~/components/message-text";
import {
  type Connection,
  parseSectionKey,
  sectionKey,
  type TravelSettings,
} from "~/core/schema";
import { type SeatsMap, seatCounts, seatStatus } from "~/core/seats";
import { formatDateSpan, type Lane } from "~/core/time";
import { formatFeet, travelMath, verdictMessage } from "~/core/travel";
import { meetingKindWords } from "~/features/course-details/words";
import { openTab, switchSection } from "~/features/schedule/actions";
import { modKey } from "~/lib/shortcuts";
import { useUi } from "~/state/ui-store";
import { Popover, PopoverContent, PopoverTrigger } from "~/ui/popover";
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";
import {
  badgeLabel,
  blockLabel,
  classLabel,
  ghostName,
  pillLabel,
} from "./labels";
import {
  BADGE_SIZE,
  type BlockEntry,
  type Box,
  type ClassEntry,
  clockLabel,
  type GhostEntry,
  ghostLabel,
  type MoreEntry,
  type Pill,
} from "./layout";
import { dimmedStyle, ghostStyle, removedStyle, tintStyle } from "./tint";
import { PILL_TONE, VERDICT_ICON, WALK_BADGE_CLASS } from "./walk-face";

// What sits in a day column: classes, blocks, ghosts and travel pills.

/** Pixel box for an item in its lane. */
export function laneStyle(
  item: Lane<{ start: number; end: number }>,
  yOf: (minute: number) => number,
): CSSProperties {
  const top = yOf(item.start);
  return {
    top: top + 1,
    height: Math.max(8, yOf(item.end) - top - 2),
    left: `calc(${(item.lane / item.lanes) * 100}% + 2px)`,
    width: `calc(${100 / item.lanes}% - 4px)`,
  };
}

/**
 * What makes a calendar item one stop of the roving tabindex
 * (calendar.tsx, keyboard.ts): `tabIndex` 0 on the one Tab lands on.
 */
export interface NavProps {
  "data-nav-key": string;
  tabIndex: number;
  "aria-describedby"?: string;
}

/**
 * A meeting's kind as course details and the landing say it: "Discussion"
 * where it fits, "Dis" in a lane too narrow for it, one spelling everywhere
 * (review round 12: it was "Dis", "discussion" and "dis").
 */
const KIND_WORDS = {
  discussion: meetingKindWords("discussion").long,
  lab: meetingKindWords("lab").long,
} as const;
const KIND_SHORT = {
  discussion: meetingKindWords("discussion").short,
  lab: meetingKindWords("lab").short,
} as const;

/** The width in px a course code needs on one line (10px mono, padding and border). */
function fitsCode(code: string): number {
  return code.length * CODE_CHAR + 14;
}

/** One letter of the calendar's 10px mono (semibold), in px. */
const CODE_CHAR = 6.2;

/**
 * What a walk's badge takes from its block's head row, in px: the badge
 * (`BADGE_SIZE`, 1px in from the block's edge) and a 4px gap before it.
 */
const BADGE_ROOM = BADGE_SIZE + 5;

/**
 * A course code in `room` px, in whole parts only (docs/RULES.md, T8): on
 * one line where it fits; else its department over its number ("CMSC" /
 * "330"), each part whole, in two rows; else nothing, never the number
 * alone (owner, round 12): the block
 * keeps its colour, and its label and tooltip name it. Always at 10px, the
 * type scale's floor (owner, round 10: smaller is below anything he'd
 * accept), so the narrowest lane a three-way split leaves at 768px shows
 * no words rather than smaller ones. Never a part cut by the block's edge: "CM$ 33(" read as
 * other characters (review round 10).
 */
export function codeLines(
  code: string,
  room: number | null,
  rows = Number.POSITIVE_INFINITY,
): string[] {
  const fits = (text: string) =>
    room === null || text.length * CODE_CHAR <= room;
  if (rows < 1) return [];
  if (fits(code)) return [code];
  const dept = code.slice(0, 4);
  const number = code.slice(4);
  if (rows >= 2 && fits(dept) && fits(number)) return [dept, number];
  // Never the number alone: "351" names no course (review round 12, at
  // 320px 15 of 25 blocks read "351", "400", "240").
  return [];
}

/**
 * Whether a class's place ("SYM 0215", "Online") fits whole on its line in
 * `room` px of the 10px sans: a little over each letter's width (M and W
 * 8.5px, other capitals and digits 6.4px, the rest 5.6px, spaces 3px;
 * "SYM 0215" draws 45.7px, "ESJ 0202" 46.4), so a place that's drawn
 * is never cut. Null room (not measured yet) fits.
 */
export function fitsPlace(place: string, room: number | null): boolean {
  if (room === null) return true;
  let width = 0;
  for (const ch of place)
    width +=
      ch === " " ? 3 : /[MW]/.test(ch) ? 8.5 : /[A-Z0-9]/.test(ch) ? 6.4 : 5.6;
  // Text renders a few percent wider in some browsers ("MTH 0303" 48.75px
  // in one, 51 in another): room to spare.
  return width * 1.08 + 1 <= room;
}

/** The calendar's 10px text's line, in rem: `text-2xs`'s 13px at 16px. */
const BLOCK_LINE_REM = 0.8125;

/** One line of a block's 10px text in px, at the person's text size. */
export function blockLinePx(): number {
  if (typeof document === "undefined") return BLOCK_LINE_REM * 16;
  const rem = Number.parseFloat(
    getComputedStyle(document.documentElement).fontSize,
  );
  return BLOCK_LINE_REM * (rem > 0 ? rem : 16);
}

/**
 * How many whole lines of `line` px a block `height` px tall holds inside
 * its `border` and its 4px of padding top and bottom (docs/RULES.md, T8).
 * A block draws 2px shorter than its time (`laneStyle`), never under 8px.
 * A line that wouldn't fit whole isn't drawn: the block clips at its
 * padding's edge, and half a line showed letter tops (review round 11).
 */
export function blockRows(
  height: number,
  border: number,
  line: number,
): number {
  const box = Math.max(8, height - 2) - 2 * border - 8;
  return Math.max(0, Math.floor((box + 0.5) / line));
}

/**
 * Which of a block's lines it draws, top to bottom, in `rows` lines: each
 * whole, in order, the lower ones dropped whole where they don't fit. A
 * line with nothing to say (null) takes no row. Same positions as given.
 */
export function wholeLines<T>(
  lines: readonly (T | null)[],
  rows: number,
): (T | null)[] {
  let left = rows;
  return lines.map((line) => {
    if (line === null || left < 1) return null;
    left -= 1;
    return line;
  });
}

/** A code's lines, each whole and on its own line. */
function CodeLines({
  code,
  className,
}: {
  code: string[];
  className?: string;
}) {
  if (code.length === 0) return null;
  return (
    <span className={cn("ident flex shrink-0 flex-col", className)}>
      {code.map((line) => (
        <span key={line} data-code-line="" className="whitespace-nowrap">
          {line}
        </span>
      ))}
    </span>
  );
}

/**
 * "Discussion" beside the code when it fits, else "Dis", else nothing: a
 * word cut to "d…" reads as a typo.
 */
export function kindWord(
  kind: keyof typeof KIND_WORDS,
  code: string,
  width: number | null,
): string | null {
  if (width === null) return KIND_WORDS[kind];
  // 10px text, about 5.4px a letter, after the code and its 4px gap.
  const room = width - fitsCode(code) - 4;
  if (KIND_WORDS[kind].length * 5.4 <= room) return KIND_WORDS[kind];
  if (KIND_SHORT[kind].length * 5.4 <= room) return KIND_SHORT[kind];
  return null;
}

/**
 * A class just taken off the plan (owner's pick 10C): a dashed outline in
 * its slot, with Undo inside, until the next change. Undo here is ⌘Z.
 */
export function RemovedSlot({
  entry,
  width = null,
  style,
  onUndo,
  nav,
}: {
  entry: Lane<ClassEntry>;
  width?: number | null;
  style: CSSProperties;
  onUndo: () => void;
  nav?: NavProps;
}) {
  // Too narrow for the code beside the button: the button alone.
  const roomy = width === null || width >= 76;
  return (
    <div
      data-removed={entry.courseCode}
      className={cn(
        "absolute z-[1] flex flex-col items-start gap-1 overflow-hidden border border-dashed px-1.5 py-1",
        RADIUS.block,
      )}
      style={{ ...style, ...removedStyle(entry.color) }}
    >
      {roomy ? (
        <span className="ident text-2xs text-muted line-through">
          {entry.courseCode}
        </span>
      ) : null}
      <WithTooltip
        label={`Put ${entry.courseCode} back`}
        shortcut={modKey("Z")}
      >
        <button
          type="button"
          onClick={onUndo}
          aria-label={`Undo removing ${entry.courseCode}`}
          {...nav}
          className={cn(
            "flex h-6 items-center gap-1 border border-hairline-strong bg-raised px-1.5 font-medium text-2xs text-fg transition-colors hover:bg-hover",
            RADIUS.control,
          )}
        >
          <Undo2 size={11} aria-hidden="true" />
          Undo
        </button>
      </WithTooltip>
    </div>
  );
}

export function ClassBlock({
  entry,
  height,
  dimmed,
  selected,
  changed = false,
  watching = false,
  registered = false,
  onOpen,
  onSections,
  tools,
  open,
  style,
  width = null,
  badge = false,
  nav,
}: {
  entry: Lane<ClassEntry>;
  height: number;
  /**
   * A walk's badge sits in its top-right corner (`TravelBadge`): the code
   * keeps clear of it, beside it where both fit, else under it.
   */
  badge?: boolean;
  /** Its width in px, so a narrow lane can stack the code; null before it's measured. */
  width?: number | null;
  nav?: NavProps;
  /** Another course's sections are showing. */
  dimmed: boolean;
  /** This course's sections are showing: it's the current one. */
  selected: boolean;
  /** In a previewed plan, this section differs from the open plan. */
  changed?: boolean;
  /** A seat watch is on for this section: a small bell, and "Watching" in the tooltip. */
  watching?: boolean;
  /**
   * Marked Registered in the Register tab: a small check where the bell
   * goes (it wins over the bell), and "Registered" in the tooltip.
   */
  registered?: boolean;
  /** A click: the block itself is passed, for a strip to pop from. */
  onOpen: (block: HTMLButtonElement) => void;
  /** A double click goes straight to the course's sections, past its strip. */
  onSections?: () => void;
  /**
   * A click pops its tool strip (./block-tools): whether that strip is
   * open now. Undefined where a click opens the course instead.
   */
  tools?: boolean;
  open: boolean;
  style: CSSProperties;
}) {
  // A walk's badge takes the head row's last BADGE_ROOM px: the code and
  // its words are weighed in what's left, or start a row lower.
  const beside = width === null || !badge ? width : width - BADGE_ROOM;
  const kind =
    entry.meetingKind === "discussion" || entry.meetingKind === "lab"
      ? kindWord(entry.meetingKind, entry.courseCode, beside)
      : null;
  const place = entry.online
    ? "Online"
    : [entry.building, entry.room].filter(Boolean).join(" ");
  // Secondary lines are softer, except when dimmed: muted text is already
  // as light as AA contrast allows.
  const soft = dimmed ? undefined : "opacity-80";
  const action = selected
    ? `Your current section, ${entry.sectionCode}`
    : open
      ? `Close ${entry.courseCode}`
      : tools !== undefined
        ? `Tools for ${entry.courseCode}`
        : `See ${entry.courseCode}'s sections`;
  // Summer sessions (and some fall and spring sections) meet for part of the
  // term; two can share a weekday and time without overlapping.
  const dates = entry.dates ? formatDateSpan(entry.dates) : null;
  // Two classes side by side on a narrow day (a wide sidebar, a phone):
  // "CMSC" over "330" reads where "CMSC3" wouldn't.
  const stacked = width !== null && width < fitsCode(entry.courseCode);
  const tight = stacked && width !== null && width < 40;
  // The narrowest lane (a three-way split at 768px) gives its padding to
  // the code.
  const bare = tight && width !== null && width < 24;
  // Whole lines only (docs/RULES.md, T8): the code first, then its time,
  // then its place, each drawn only where the block's height holds it.
  const all = blockRows(height, 1, blockLinePx());
  // Inside its border, a narrow lane's code may use its 2px padding: the
  // block clips at its padding's edge, not its words'.
  const pad = bare ? 2 : tight ? 4 : 14;
  const besideBadge =
    badge && width !== null
      ? codeLines(entry.courseCode, width - pad - BADGE_ROOM, all)
      : null;
  // No room beside the badge: the code starts a row under it.
  const under = besideBadge !== null && besideBadge.length === 0;
  const rows = under ? all - 1 : all;
  const code =
    besideBadge && !under
      ? besideBadge
      : codeLines(entry.courseCode, width === null ? null : width - pad, rows);
  // A lane that stacks the code has no room for a place worth reading, and
  // a place is whole or not drawn (review round 13: "SYM 02…" at 768px).
  const [clock = null, where = null] = wholeLines(
    [
      clockLabel(entry.start, entry.end, width, tight ? 6 : 14),
      stacked || !fitsPlace(place, width === null ? null : width - 14)
        ? null
        : place || null,
    ],
    // The code's lines hold "discussion" and the marks beside them.
    rows - code.length,
  );
  // Without a code line, the row of "discussion" and marks goes too.
  const head = code.length > 0;
  return (
    <WithTooltip
      label={
        dates || watching || registered ? (
          <span className="flex flex-col">
            <span>{action}</span>
            {dates ? (
              <span className="tnum opacity-70">Meets {dates}</span>
            ) : null}
            {registered ? <span className="opacity-70">Registered</span> : null}
            {watching ? (
              <span className="opacity-70">Watching for a seat</span>
            ) : null}
          </span>
        ) : (
          action
        )
      }
    >
      <button
        type="button"
        onClick={(e) => onOpen(e.currentTarget)}
        onDoubleClick={onSections}
        aria-haspopup={tools !== undefined && !open ? "dialog" : undefined}
        aria-expanded={tools !== undefined && !open ? tools : undefined}
        data-course={entry.courseCode}
        // Its section and times, for a pill's test to find the two classes
        // it joins (e2e/travel-pills.spec.ts).
        data-at={`${entry.sectionKey}@${entry.start}-${entry.end}`}
        // Forced colors drop the ring (a box-shadow); styles.css draws a
        // thicker border instead.
        data-selected={selected || changed ? "" : undefined}
        aria-label={`${classLabel(entry)}${registered ? ", registered" : ""}${watching ? ", watching for a seat" : ""}`}
        data-watching={watching ? "" : undefined}
        data-registered={registered ? "" : undefined}
        {...nav}
        className={cn(
          "absolute z-[1] flex flex-col justify-start overflow-hidden border py-1 text-left transition-colors duration-(--dur-quick)",
          RADIUS.block,
          bare ? "px-0" : tight ? "px-0.5" : "px-1.5",
          (selected || changed) && "ring-2 ring-fg/70",
        )}
        style={{
          ...style,
          ...(dimmed ? dimmedStyle(entry.color) : tintStyle(entry.color)),
        }}
      >
        {under ? <div aria-hidden="true" className="h-3 shrink-0" /> : null}
        {head ? (
          <div className="flex items-baseline gap-1 text-2xs">
            {/* The code wins the space; "discussion" gives way on narrow days. */}
            <CodeLines code={code} className="font-semibold" />
            {kind ? (
              <span className={cn("min-w-0 truncate font-normal", soft)}>
                {kind}
              </span>
            ) : null}
            {registered && !tight ? (
              <CircleCheck
                size={10}
                strokeWidth={2.5}
                aria-hidden
                className="ml-auto shrink-0 self-center"
              />
            ) : watching && !tight ? (
              <Bell
                size={9}
                fill="currentColor"
                aria-hidden
                className="ml-auto shrink-0 self-center"
              />
            ) : null}
            {badge && !under ? (
              <span
                aria-hidden="true"
                className="ml-auto shrink-0"
                style={{ width: BADGE_ROOM - 6 }}
              />
            ) : null}
          </div>
        ) : null}
        {clock ? (
          <div className={cn("tnum truncate text-2xs", soft)}>{clock}</div>
        ) : null}
        {where ? (
          <div
            data-place-line=""
            className={cn("overflow-hidden whitespace-nowrap text-2xs", soft)}
          >
            {where}
          </div>
        ) : null}
      </button>
    </WithTooltip>
  );
}

export function BusyBlock({
  entry,
  height,
  dimmed,
  style,
  width = null,
  nav,
}: {
  entry: Lane<BlockEntry>;
  nav?: NavProps;
  height: number;
  dimmed: boolean;
  style: CSSProperties;
  /** Its width in px, for what the time line can fit; null before it's measured. */
  width?: number | null;
}) {
  // Whole lines only (docs/RULES.md, T8): its label, then its time.
  const [label = null, clock = null] = wholeLines(
    [entry.label, clockLabel(entry.start, entry.end, width, 14)],
    blockRows(height, 1, blockLinePx()),
  );
  return (
    <WithTooltip label="Edit in Blocks" shortcut="5">
      <button
        type="button"
        onClick={() => openTab("blocks", "click")}
        aria-label={blockLabel(entry)}
        // The label is the person's own words: autocapture skips it
        // (docs/ANALYTICS.md "Privacy").
        data-private=""
        {...nav}
        className={cn(
          "stripes absolute z-[1] flex flex-col justify-start overflow-hidden border bg-panel px-1.5 py-1 text-left transition-colors duration-(--dur-quick)",
          RADIUS.block,
          // Dimmed with color, not opacity, so its words stay readable.
          dimmed
            ? "border-hairline/60 text-faint"
            : "border-hairline text-muted",
        )}
        style={style}
      >
        {label ? (
          <div className="truncate font-semibold text-2xs">{label}</div>
        ) : null}
        {clock ? <div className="tnum truncate text-2xs">{clock}</div> : null}
      </button>
    </WithTooltip>
  );
}

/**
 * What a "+N" block says, top to bottom, in `room` px and `rows` lines. A
 * block that's all of its day's cluster (`code` given: its first class)
 * names that class and counts the rest, "CMSC351 +2", or "CMSC" /
 * "351 +2" where it's narrow, as 390px's lanes do, never a bare "3"
 * (owner, review round 14, at 768px); a code's parts are whole (T8). A
 * walk's badge in its corner takes `BADGE_ROOM` off its first line, or a
 * row (`spacer`) where nothing fits beside it. Else it counts them, "+3";
 * with no line at all, it says nothing.
 */
export function moreLines(
  code: string | null,
  n: number,
  room: number | null,
  rows: number,
  badge: boolean,
): { spacer: boolean; lines: string[] } {
  // No line's room (a section drawn over it, `textRoom`): no words.
  if (rows < 1) return { spacer: false, lines: [] };
  const fits = (text: string, px: number | null) =>
    px === null || text.length * CODE_CHAR <= px;
  const named = (first: number | null, left: number) => {
    if (code === null) return null;
    const more = `+${n - 1}`;
    const dept = code.slice(0, 4);
    const number = code.slice(4);
    const ways = [
      [`${code} ${more}`],
      [code, more],
      [dept, `${number} ${more}`],
      [dept, number, more],
    ];
    return (
      ways.find(
        (lines) =>
          lines.length <= left &&
          fits(lines[0] ?? "", first) &&
          lines.slice(1).every((line) => fits(line, room)),
      ) ?? null
    );
  };
  const beside = badge && room !== null ? room - BADGE_ROOM : room;
  const inline = named(beside, rows);
  if (inline) return { spacer: false, lines: inline };
  if (badge) {
    const below = named(room, rows - 1);
    if (below) return { spacer: true, lines: below };
  }
  const count = `+${n}`;
  return { spacer: badge && !fits(count, beside), lines: [count] };
}

/**
 * Side-by-side classes too narrow to name, as one block that counts them
 * ("+2"; `foldLanes`): never a blank coloured lozenge (review round 13).
 * A click lists them, each opening its course (a block, the Blocks tab).
 */
export function MoreBlock({
  entry,
  style,
  width = null,
  height = null,
  badge = false,
  dimmed = false,
  onOpenCourse,
  nav,
}: {
  entry: Lane<MoreEntry>;
  /** Another course's sections are showing, and it doesn't lead with that course. */
  dimmed?: boolean;
  style: CSSProperties;
  /** Its size in px, for what its words fit; null before it's measured. */
  width?: number | null;
  height?: number | null;
  /** A walk's badge sits in its top-right corner (`TravelBadge`). */
  badge?: boolean;
  onOpenCourse: (courseCode: ClassEntry["courseCode"]) => void;
  nav?: NavProps;
}) {
  const n = entry.items.length;
  const names = entry.items.map((e) =>
    e.kind === "class" ? e.courseCode : e.label,
  );
  const label = `${entry.alone ? n : `${n} more`} at this time: ${names.join(", ")}`;
  const first = entry.items.find((e) => e.kind === "class");
  const { spacer, lines } = moreLines(
    entry.alone && first ? first.courseCode : null,
    n,
    width === null ? null : width - 4,
    height === null
      ? Number.POSITIVE_INFINITY
      : blockRows(height, 1, blockLinePx()),
    badge,
  );
  return (
    <Popover>
      <WithTooltip label={names.join(", ")}>
        <PopoverTrigger
          render={
            <button
              type="button"
              data-more={n}
              // What it holds, for a walk's test to find its classes.
              data-holds={entry.items
                .map((e) =>
                  e.kind === "class"
                    ? `${e.sectionKey}@${e.start}-${e.end}`
                    : e.key,
                )
                .join(" ")}
              aria-label={label}
              {...nav}
              className={cn(
                "absolute z-[1] flex flex-col justify-start overflow-hidden border border-hairline-strong bg-raised px-0.5 py-1 font-semibold text-2xs text-fg",
                entry.alone ? "items-start" : "items-center",
                RADIUS.block,
              )}
              style={{
                ...style,
                ...(first
                  ? dimmed
                    ? dimmedStyle(first.color)
                    : tintStyle(first.color)
                  : null),
              }}
            />
          }
        >
          {spacer ? <span aria-hidden="true" className="h-3 shrink-0" /> : null}
          {lines.map((line) => (
            <span
              key={line}
              data-code-line=""
              className="ident whitespace-nowrap"
            >
              {line}
            </span>
          ))}
        </PopoverTrigger>
      </WithTooltip>
      <PopoverContent
        className="w-64 p-1"
        side="right"
        aria-label="Classes at this time"
      >
        {entry.items.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() =>
              item.kind === "class"
                ? onOpenCourse(item.courseCode)
                : openTab("blocks", "click")
            }
            data-private={item.kind === "block" ? "" : undefined}
            className={cn(
              "flex min-h-8 w-full flex-col justify-center px-2 py-1 text-left hover:bg-hover",
              RADIUS.rowMulti,
            )}
          >
            <span
              className={cn(
                "text-sm",
                item.kind === "class" ? "ident font-medium" : "font-medium",
              )}
            >
              {item.kind === "class"
                ? `${item.courseCode} ${item.sectionCode}`
                : item.label}
            </span>
            <span className="tnum w-full truncate text-muted text-xs">
              {(item.kind === "class" ? classLabel(item) : blockLabel(item))
                .split(", ")
                .slice(1)
                .join(", ")}
            </span>
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}

function ghostWords(entry: GhostEntry): string {
  const words = [entry.instructors || "Instructor TBA"];
  if (entry.full) words.push("full");
  if (entry.overlaps)
    words.push(`overlaps ${entry.overlapsWith ?? "another class"}`);
  return words.join(" · ");
}

/**
 * Another section of the open course (SPEC §3.3): dashed, labeled with its
 * code and instructor, plus "Full" or "Overlaps" where true. Overlaps is
 * words only: it's a choice being weighed, so no red (DESIGN §5).
 */
export function Ghost({
  entry,
  height,
  width,
  readOnly,
  seats,
  style,
  nav = null,
}: {
  entry: Lane<GhostEntry>;
  height: number;
  /** Its width in px, for what the label can fit; null before it's measured. */
  width: number | null;
  readOnly: boolean;
  seats: SeatsMap | null;
  style: CSSProperties;
  /** Null for an overlay, which is drawn over its merge and isn't a stop. */
  nav?: NavProps | null;
}) {
  const setPreview = useUi((s) => s.setPreviewSection);
  const merged = entry.sectionCodes.length > 1;
  const label = ghostLabel(entry, width);
  const narrow = width !== null && width < 44;
  // Name what it overlaps where there's room: the ghost covers its label.
  const overlapWords =
    entry.overlapsWith &&
    (width === null || (entry.overlapsWith.length + 9) * 6.1 + 16 <= width)
      ? `Overlaps ${entry.overlapsWith}`
      : "Overlaps";
  const course = parseSectionKey(entry.sectionKey)?.courseCode ?? "";
  // Its words in whole parts (docs/RULES.md, T8): "PSYC…" and "0301 ×" cut
  // by the edge read as other words (review round 10).
  const room = width === null ? null : width - (narrow ? 4 : 15);
  const whole = (text: string) =>
    room === null || text.length * CODE_CHAR <= room;
  // Whole lines only (docs/RULES.md, T8): its course, its section, its
  // instructor, then Full or Overlaps, each where the height holds it.
  const rows = blockRows(height, 1.5, blockLinePx());
  const code = codeLines(course, room, rows);
  const [text = null, instructor = null, flag = null] = wholeLines(
    [
      whole(label.text) ? label.text : null,
      label.instructor ? entry.instructors || "Instructor TBA" : null,
      (entry.full || entry.overlaps) &&
      whole(entry.full ? "Full" : overlapWords)
        ? entry.full
          ? "Full"
          : overlapWords
        : null,
    ],
    rows - code.length,
  );
  const count =
    text && label.count && whole(`${text} ${label.count}`) ? label.count : null;
  const body = (
    <>
      {/* Its course first, as every block on the calendar: a seventh
          course shares a colour (~/core/color, `nextCourseColor`), so
          the colour is never the only cue to whose section this is. */}
      <div data-ghost-course="" className="font-semibold text-2xs">
        <CodeLines code={code} />
      </div>
      {text ? (
        <div className="ident flex items-baseline gap-1 font-medium text-2xs">
          {/* The code must read: it never gives way to "×3". */}
          <span
            data-code-line=""
            data-ghost-section=""
            className="shrink-0 whitespace-nowrap"
          >
            {text}
          </span>
          {count ? (
            <span className="whitespace-nowrap font-normal opacity-75">
              {count}
            </span>
          ) : null}
        </div>
      ) : null}
      {instructor ? (
        <div className="truncate text-2xs opacity-80">{instructor}</div>
      ) : null}
      {flag ? (
        <div className="whitespace-nowrap font-medium text-2xs">{flag}</div>
      ) : null}
    </>
  );
  const className = cn(
    "absolute z-10 flex flex-col justify-start overflow-hidden border-[1.5px] py-1 text-left",
    RADIUS.block,
    narrow ? "px-0.5" : "px-1.5",
    "fade-in-0 animate-in duration-(--dur-base) ease-out",
    entry.previewed ? "z-20 border-solid shadow-md" : "border-dashed",
  );
  const boxStyle = {
    ...style,
    ...(entry.previewed ? tintStyle(entry.color) : ghostStyle(entry.color)),
  };
  const shown = entry.previewCode ?? entry.sectionCodes[0] ?? "";

  // A preview inside a merged stretch, drawn at its own time over the merge.
  if (entry.overlay)
    return (
      <div
        aria-hidden="true"
        className={cn(className, "pointer-events-none")}
        style={boxStyle}
      >
        {body}
      </div>
    );

  // Pointing at a ghost previews it, and so does focusing it: the keyboard
  // compares sections the way the pointer does. Only a pointer that moves
  // onto it, as Search's rows do: when the page moves under a still one (a
  // phone's drawer coming down to half after a tap opened a course), the
  // browser says the pointer entered whatever is under it now, which
  // previewed a section and scrolled its row half under the panel's
  // sticky band.
  const show = () => {
    if (useUi.getState().previewSection !== entry.sectionKey)
      setPreview(entry.sectionKey);
  };
  const hide = () => {
    if (useUi.getState().previewSection === entry.sectionKey) setPreview(null);
  };
  const hover = {
    onPointerMove: show,
    onPointerLeave: hide,
    onFocus: show,
    onBlur: hide,
    ...nav,
  };
  const parsed = parseSectionKey(entry.sectionKey);
  if (!parsed) return null;

  if (readOnly)
    return (
      <WithTooltip label="Save a copy to change sections">
        {/* A button that does nothing, so it can be reached and read. */}
        <button
          type="button"
          aria-disabled="true"
          aria-label={ghostName(entry, parsed.courseCode, { readOnly: true })}
          className={className}
          style={boxStyle}
          data-ghost={shown}
          {...hover}
        >
          {body}
        </button>
      </WithTooltip>
    );

  if (!merged)
    return (
      <WithTooltip
        label={
          <span className="flex flex-col">
            <span>Switch to {shown}</span>
            <span className="opacity-70">{ghostWords(entry)}</span>
          </span>
        }
        shortcut="↵"
      >
        <button
          type="button"
          data-ghost={shown}
          aria-label={ghostName(entry, parsed.courseCode)}
          className={className}
          style={boxStyle}
          onClick={() =>
            switchSection(parsed.courseCode, parsed.sectionCode, "ghost")
          }
          {...hover}
        >
          {body}
        </button>
      </WithTooltip>
    );

  return (
    <Popover>
      <WithTooltip label={`Pick one of ${entry.sectionCodes.length} sections`}>
        <PopoverTrigger
          render={
            <button
              type="button"
              data-ghost={shown}
              aria-label={ghostName(entry, parsed.courseCode)}
              className={className}
              style={boxStyle}
              {...hover}
            />
          }
        >
          {body}
        </PopoverTrigger>
      </WithTooltip>
      <PopoverContent
        className="w-64 p-1"
        side="right"
        aria-label={`Sections of ${parsed.courseCode}`}
      >
        <div className="px-2 pt-1 pb-1.5 text-muted text-xs">
          {entry.sameTimes
            ? "Same times · pick a section"
            : "Pick a section · each one's times"}
        </div>
        {entry.sectionCodes.map((sectionCode) => {
          const key = sectionKey(parsed.courseCode, sectionCode);
          const status = seatStatus(seatCounts(seats, key));
          const when = entry.sameTimes ? null : entry.when[sectionCode];
          return (
            <WithTooltip key={sectionCode} label={`Switch to ${sectionCode}`}>
              <button
                type="button"
                onClick={() =>
                  switchSection(parsed.courseCode, sectionCode, "ghost")
                }
                // The calendar shows the row's section while it's pointed
                // at, by a pointer that moved there (see `show`, above).
                onPointerMove={() => {
                  if (useUi.getState().previewSection !== key) setPreview(key);
                }}
                onPointerLeave={() => {
                  if (useUi.getState().previewSection === key) setPreview(null);
                }}
                className={cn(
                  "flex min-h-8 w-full flex-col justify-center px-2 py-1 text-left hover:bg-hover",
                  RADIUS.rowMulti,
                )}
              >
                <span className="flex w-full items-baseline gap-2">
                  <span className="ident font-medium text-sm">
                    {sectionCode}
                  </span>
                  <span
                    className={cn(
                      "tnum ml-auto text-xs",
                      status.level === "full"
                        ? "text-error"
                        : status.level === "low"
                          ? "text-warn"
                          : "text-muted",
                    )}
                  >
                    {status.words}
                  </span>
                </span>
                {when ? (
                  <span className="tnum w-full truncate text-muted text-xs">
                    {when}
                  </span>
                ) : null}
              </button>
            </WithTooltip>
          );
        })}
      </PopoverContent>
    </Popover>
  );
}

/** A walk's words, for its pill's or its badge's tooltip. */
function WalkWords({
  connection: c,
  travel,
  touch = false,
}: {
  connection: Connection;
  travel: TravelSettings;
  /** A finger's: no click to speak of. */
  touch?: boolean;
}) {
  const math = travelMath(c, travel);
  return (
    <span className="flex flex-col">
      {c.walkMinutes !== null ? (
        <span className="font-medium">
          {c.walkMinutes} min walk, {c.from.building} to {c.to.building}
        </span>
      ) : null}
      <span>{messageToText(verdictMessage(c))}</span>
      <span className="opacity-70">
        {c.walkMinutes === null ? `${c.from.building} to ${c.to.building}` : ""}
        {math
          ? `${c.walkMinutes === null ? " · " : ""}${formatFeet(math.distanceFeet)} at ${math.mph} mph`
          : ""}
        {touch ? "" : " · click for details"}
      </span>
    </span>
  );
}

/**
 * The tight and not-enough walks into a class whose pills don't fit their
 * gap: one badge in the class's top-right corner, part of its block, the
 * worst walk's icon in the tone Travel and Problems give it (docs/RULES.md,
 * T9; owner, review round 14: the 2px gap marks read as gridlines). Its
 * name and tooltip say every walk into the class; a click opens the walk's
 * details (a list of them, for several), and a tap (no hover on a touch
 * screen) shows the same words in a card, with the way to each one's
 * details.
 */
export function TravelBadge({
  walks,
  verdict,
  box,
  travel,
  selected,
  onOpen,
  onIntent,
  nav,
}: {
  /** Worst first (`placePills`). */
  walks: readonly Pill[];
  verdict: "tight" | "insufficient";
  /** Its box, in px on its column. */
  box: Box;
  travel: TravelSettings;
  selected: boolean;
  onOpen: (connection: Connection) => void;
  onIntent?: () => void;
  nav?: NavProps;
}) {
  const [card, setCard] = useState(false);
  const touched = useRef(false);
  const Icon = VERDICT_ICON[verdict];
  const first = walks[0]?.connection;
  if (!first) return null;
  const words = (touch: boolean) => (
    <span className="flex flex-col gap-2">
      {walks.map((p) => (
        <WalkWords
          key={p.key}
          connection={p.connection}
          travel={travel}
          touch={touch}
        />
      ))}
    </span>
  );
  return (
    <Popover
      open={card}
      onOpenChange={(next) => {
        // A mouse's click or a key goes straight to the walk's details,
        // as a pill's does; a finger, or several walks, get the words first.
        if (next && !touched.current && walks.length === 1) {
          onOpen(first);
          return;
        }
        setCard(next);
      }}
    >
      <WithTooltip label={words(false)}>
        <PopoverTrigger
          render={
            <button
              type="button"
              onPointerDown={(e) => {
                touched.current = e.pointerType === "touch";
              }}
              onKeyDown={() => {
                touched.current = false;
              }}
              onPointerEnter={onIntent}
              onFocus={onIntent}
              data-verdict={verdict}
              data-walk="badge"
              // Each walk it says, for a test to find its classes.
              data-walks-in={walks
                .map(
                  ({ connection: c }) =>
                    `${c.from.sectionKey}@${c.from.time}>${c.to.sectionKey}@${c.to.time}`,
                )
                .join(" ")}
              data-selected={selected ? "" : undefined}
              aria-label={badgeLabel(walks.map((p) => p.connection))}
              {...nav}
              className={cn(
                // The landing page's demo draws the same face (./walk-face).
                WALK_BADGE_CLASS,
                "z-[2] cursor-pointer outline-none focus-visible:ring-3 focus-visible:ring-ring/30",
                PILL_TONE[verdict],
                selected && "ring-2 ring-fg/70",
              )}
              style={{
                left: box.left,
                top: box.top,
                width: box.right - box.left,
                height: box.bottom - box.top,
              }}
            />
          }
        >
          <Icon size={10} aria-hidden="true" />
        </PopoverTrigger>
      </WithTooltip>
      <PopoverContent className="w-64 p-3 text-xs" side="bottom">
        {walks.map((p, i) => (
          <div key={p.key} className={cn(i > 0 && "mt-3")}>
            <WalkWords connection={p.connection} travel={travel} touch />
            <button
              type="button"
              onClick={() => {
                setCard(false);
                onOpen(p.connection);
              }}
              className={cn(
                "mt-2 w-full border border-hairline px-2 py-1.5 text-left font-medium hover:bg-hover",
                RADIUS.control,
              )}
            >
              See the route
              {walks.length > 1
                ? ` from ${parseSectionKey(p.connection.from.sectionKey)?.courseCode ?? p.connection.from.building}`
                : ""}
            </button>
          </div>
        ))}
      </PopoverContent>
    </Popover>
  );
}

/** "6 min" between back-to-back classes in different buildings (SPEC §3.3). */
export function TravelPill({
  pill,
  top,
  x = 0.5,
  travel,
  selected,
  onOpen,
  onIntent,
  nav,
}: {
  pill: Pill;
  top: number;
  /** Across the column, 0.5 centered: the lane its classes share (`placePills`). */
  x?: number;
  travel: TravelSettings;
  selected: boolean;
  onOpen: (connection: Connection) => void;
  /** Hovered or focused: connection details are likely next. */
  onIntent?: () => void;
  nav?: NavProps;
}) {
  // Color is never the only sign (WCAG 1.4.1): a tight or impossible
  // connection swaps the route icon for a warning one.
  const Icon = VERDICT_ICON[pill.connection.verdict];
  const c = pill.connection;
  const known = c.walkMinutes !== null;
  return (
    <WithTooltip label={<WalkWords connection={c} travel={travel} />}>
      <button
        type="button"
        onClick={() => onOpen(c)}
        onPointerEnter={onIntent}
        onFocus={onIntent}
        data-verdict={c.verdict}
        data-walk="pill"
        data-from={`${c.from.sectionKey}@${c.from.time}`}
        data-to={`${c.to.sectionKey}@${c.to.time}`}
        data-selected={selected ? "" : undefined}
        aria-label={pillLabel(c)}
        {...nav}
        // The button is a 24px-tall target (WCAG 2.5.8); the pill drawn
        // inside it stays 20px so it doesn't crowd the classes around it.
        className={cn(
          "-translate-x-1/2 -translate-y-1/2 absolute z-20 flex h-6 items-center",
          RADIUS.control,
        )}
        style={{ top, left: `${x * 100}%` }}
      >
        <span
          className={cn(
            "tnum flex h-5 items-center gap-1 whitespace-nowrap border bg-raised px-1.5 text-2xs shadow-xs",
            RADIUS.control,
            PILL_TONE[c.verdict],
            selected && "ring-2 ring-fg/70",
          )}
        >
          <Icon size={10} aria-hidden="true" />
          {known ? `${c.walkMinutes} min` : null}
        </span>
      </button>
    </WithTooltip>
  );
}
