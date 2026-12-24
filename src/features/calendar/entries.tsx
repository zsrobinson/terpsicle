import { cn } from "cn";
import { Bell, CircleCheck, Undo2 } from "lucide-react";
import { type CSSProperties, type PointerEvent, useRef, useState } from "react";
import { messageToText } from "~/components/message-text";
import { PROBLEM_ICON } from "~/components/problem-icons";
import {
  type Connection,
  parseSectionKey,
  sectionKey,
  type TravelSettings,
} from "~/core/schema";
import type { SeatsMap } from "~/core/seats";
import { formatDateSpan, type Lane } from "~/core/time";
import {
  formatFeet,
  travelMath,
  verdictMessage,
  walkPhrase,
} from "~/core/travel";
import { listWords } from "~/core/words";
import { openBlock } from "~/features/blocks/actions";
import { SeatWords } from "~/features/course-details/seat-words";
import { meetingKindWords } from "~/features/course-details/words";
import { switchSection } from "~/features/schedule/actions";
import { useEasternLabel } from "~/hooks/use-eastern-label";
import { modKey } from "~/lib/shortcuts";
import { useUi } from "~/state/ui-store";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { ListRow, ROW_COVER, RowList } from "~/ui/list-row";
import { PhraseLine } from "~/ui/phrase-line";
import { hovers } from "~/ui/pointer";
import { Popover, PopoverContent, PopoverTrigger } from "~/ui/popover";
import { POPUP_SCROLL } from "~/ui/popup";
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";
import {
  badgeLabel,
  blockLabel,
  classLabel,
  ghostAction,
  ghostName,
  moreLabel,
  pillLabel,
} from "./labels";
import {
  BADGE_SIZE,
  type BlockEntry,
  type Box,
  type ClassEntry,
  CODE_CHAR,
  clockLabel,
  type GhostEntry,
  ghostCountFits,
  ghostLabel,
  LARGE,
  type MoreEntry,
  type Pill,
  SMALL,
} from "./layout";
import {
  dotStyle,
  ghostStyle,
  removedStyle,
  ringStyle,
  tintStyle,
} from "./tint";
import {
  BADGE_TONE,
  PILL_TONE,
  VERDICT_ICON,
  WALK_BADGE_CLASS,
} from "./walk-face";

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
 * A meeting's kind as course details and the landing say it, one spelling
 * everywhere, and only whole: "Discussion", never "Dis"
 * or any piece of it.
 */
const KIND_WORDS = {
  discussion: meetingKindWords("discussion").long,
  lab: meetingKindWords("lab").long,
} as const;

/** About a letter of the blocks' 12px sans, in px, with room to spare. */
const KIND_CHAR = 7;

/**
 * A block's side padding and border, both sides, in px: 6px a side, then
 * 4px, then 2px, in the narrow lanes where only that keeps the code whole.
 */
const PAD = { roomy: 14, snug: 10, tight: 6 } as const;

const PAD_CLASS = { roomy: "px-1.5", snug: "px-1", tight: "px-0.5" } as const;

/**
 * How a block sets its words: its side padding, and 10px where 12px can't hold
 * its code, or 14px where the whole week has the room (`largeWords`).
 */
export type BlockFace = {
  pad: keyof typeof PAD;
  small: boolean;
  large?: boolean;
};

const LARGE_FACE: BlockFace = { pad: "roomy", small: false, large: true };

/** A face's words against 12px ones: its letters, and its line. */
const scaleOf = (face: BlockFace) =>
  face.small ? SMALL : face.large ? LARGE : { char: 1, line: 1 };

const sizeClass = (face: BlockFace) =>
  face.small ? "text-2xs" : face.large ? "text-sm" : "text-xs";

/** A day this wide, in px at the usual text size, reads as a big screen's. */
const LARGE_DAY = 240;

/**
 * Whether this week's blocks say their words at 14px: on a big screen, where
 * 12px ones are lost in a day this wide. Only where a 50-minute class still
 * says all it did, its code, its time and its place, so a bigger word never
 * costs another; and for the whole week at once, so its blocks match.
 */
export function largeWords(dayWidth: number, hourHeight: number): boolean {
  if (dayWidth / textScale() < LARGE_DAY) return false;
  const line = faceLine(LARGE_FACE, blockLinePx());
  return blockFit((50 / 60) * hourHeight, line).rows >= 3;
}

/** The faces a block tries, the most comfortable first. */
const FACES: readonly BlockFace[] = [
  { pad: "roomy", small: false },
  { pad: "snug", small: false },
  { pad: "tight", small: false },
  { pad: "snug", small: true },
  { pad: "tight", small: true },
];

/**
 * The room a block's words have in `face`, as 12px text would measure it;
 * null before it's measured. Larger text takes more of the same block: at
 * 200% a block has half the room, so a code it can't hold whole is left
 * out rather than cut.
 */
function faceRoom(face: BlockFace, width: number | null): number | null {
  if (width === null) return null;
  return (width / textScale() - PAD[face.pad]) / scaleOf(face).char;
}

/** A line of a block's text in `face`, in px, from its 12px line. */
const faceLine = (face: BlockFace, line: number) => line * scaleOf(face).line;

/**
 * The face a course code fits whole on one line in, in a block this wide: a
 * code is one word and never wraps ("STAT" over "400"). Null where not even
 * 10px holds it: the block says nothing, and its label and tooltip name it.
 */
export function codeFace(code: string, width: number | null): BlockFace | null {
  return (
    FACES.find((face) => {
      const room = faceRoom(face, width);
      return room === null || code.length * CODE_CHAR <= room;
    }) ?? null
  );
}

/**
 * A course code as a block writes it: whole on one line (`codeFace`), else, in
 * a lane narrowed by the sections being compared beside it, its department over
 * its number ("CMSC" / "330"), never the number alone. No lines where neither
 * fits.
 */
export function codeLines(
  code: string,
  width: number | null,
): { lines: string[]; face: BlockFace } {
  const face = codeFace(code, width);
  if (face) return { lines: [code], face };
  const parts = [code.slice(0, 4), code.slice(4)];
  for (const small of [false, true]) {
    const tight: BlockFace = { pad: "tight", small };
    const room = faceRoom(tight, width);
    if (parts.every((p) => room === null || p.length * CODE_CHAR <= room))
      return { lines: parts, face: tight };
  }
  return { lines: [], face: { pad: "tight", small: true } };
}

/**
 * What a walk's badge takes from its block's head row, in px: the badge
 * (`BADGE_SIZE`, 1px in from the block's edge) and a 4px gap before it.
 */
const BADGE_ROOM = BADGE_SIZE + 5;

/**
 * About a line of the calendar's 12px sans in px ("10am", "SYM 0215"), a
 * little over each letter's width, since text renders a few percent wider
 * in some browsers: a line that's drawn is never cut.
 */
function sansWidth(text: string): number {
  let width = 0;
  for (const ch of text)
    width +=
      ch === " "
        ? 3.4
        : /[MW]/.test(ch)
          ? 10.2
          : /[A-Z]/.test(ch)
            ? 7.6
            : /[0-9]/.test(ch)
              ? 6.9
              : 6.7;
  return width * 1.04 + 1;
}

/** Whether a class's place fits whole in `room` px. Null room (not measured yet) fits. */
export function fitsPlace(place: string, room: number | null): boolean {
  return room === null || sansWidth(place) <= room;
}

/** The calendar's 12px text's line, in rem: `text-xs`'s 16px. */
const BLOCK_LINE_REM = 1;

/** One line of a block's text in px, at the person's text size. */
export function blockLinePx(): number {
  return BLOCK_LINE_REM * 16 * textScale();
}

/** The person's text size against the usual 16px: 2 at 200%. */
function textScale(): number {
  if (typeof document === "undefined") return 1;
  const rem = Number.parseFloat(
    getComputedStyle(document.documentElement).fontSize,
  );
  return rem > 0 ? rem / 16 : 1;
}

/**
 * How many whole lines of `line` px a block `height` px tall holds, and its
 * padding top and bottom: 6px where two lines fit inside that; a shorter block
 * gives its padding to its words before it drops one. A block draws 2px shorter
 * than its time (`laneStyle`), never under 8px. Half a pixel short still counts
 * (layout rounding).
 */
export function blockFit(
  height: number,
  line: number,
): { rows: number; pad: number } {
  const inner = Math.max(8, height - 2) - 2;
  const full = Math.floor((inner - 12 + 0.5) / line);
  if (full >= 2) return { rows: full, pad: 6 };
  const rows = Math.max(0, Math.floor((inner - 4 + 0.5) / line));
  return { rows, pad: Math.min(6, Math.max(2, (inner - rows * line) / 2)) };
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

/**
 * Where a class's kind goes, whole: beside its code where both fit one line
 * ("CMSC330 Discussion"); else on its own line under the code where the block
 * has that line and the word fits it; else not at all, and its tooltip, label
 * and details say it. Never a short form.
 */
export function kindPlace(
  kind: keyof typeof KIND_WORDS,
  code: string | null,
  room: number | null,
  rows: number,
): { word: string; at: "beside" | "below" } | null {
  const word = KIND_WORDS[kind];
  if (code === null) return null;
  if (room === null) return { word, at: "beside" };
  const long = word.length * KIND_CHAR;
  // After the code and its 4px gap.
  if (long <= room - code.length * CODE_CHAR - 4) return { word, at: "beside" };
  if (rows >= 2 && long <= room) return { word, at: "below" };
  return null;
}

/**
 * A class just taken off the plan: a dashed outline in its slot, with Undo
 * inside, until the next change. Undo here is ⌘Z.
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
  const roomy = width === null || width / textScale() >= 66;
  return (
    <div
      data-removed={entry.courseCode}
      className={cn(
        "absolute z-[1] flex flex-col items-start gap-1 overflow-hidden border border-dashed p-1.5",
        RADIUS.block,
      )}
      style={{ ...style, ...removedStyle(entry.color) }}
    >
      {roomy ? (
        <span className="ident text-muted text-xs line-through">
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
            "flex h-6 items-center gap-1 border border-hairline-strong bg-raised px-1.5 font-medium text-fg text-xs transition-colors hover:bg-hover",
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
  large = false,
  nav,
}: {
  entry: Lane<ClassEntry>;
  height: number;
  /** The week's words are 14px (`largeWords`). */
  large?: boolean;
  /**
   * A walk's badge is drawn in its bottom-right corner (`TravelBadge`):
   * its lines keep their top, and a line the badge would meet goes whole
   * (`classBlockText`).
   */
  badge?: boolean;
  /** Its width in px, so a narrow lane can stack the code; null before it's measured. */
  width?: number | null;
  nav?: NavProps;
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
  const { code, kind, clock, where, face, padY } = classBlockText(
    entry,
    width,
    height,
    badge,
    large,
  );
  const tight = face.pad === "tight";
  const soft = "opacity-80";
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
  // Its strip of tools hangs under it, near other classes: the ring says whose.
  const ringed = selected || changed || tools === true;
  // Without a code line, the row of "discussion" and marks goes too.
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
        data-selected={ringed ? "" : undefined}
        aria-label={`${classLabel(entry)}${registered ? ", registered" : ""}${watching ? ", watching for a seat" : ""}`}
        data-watching={watching ? "" : undefined}
        data-registered={registered ? "" : undefined}
        {...nav}
        className={cn(
          "press-ink absolute z-[1] flex flex-col justify-start overflow-hidden border text-left transition-colors duration-(--dur-quick)",
          sizeClass(face),
          RADIUS.block,
          PAD_CLASS[face.pad],
          // In the course's own hue (`tintStyle`'s `--tw-ring-color`).
          ringed && "ring-2",
        )}
        style={{
          ...style,
          ...tintStyle(entry.color),
          ...(ringed ? ringStyle(entry.color) : null),
          paddingBlock: padY,
        }}
      >
        {code.slice(0, -1).map((part) => (
          <div key={part}>
            <span data-code-line="" className="ident font-medium">
              {part}
            </span>
          </div>
        ))}
        {code.length > 0 ? (
          <div className="flex items-baseline gap-1">
            {/* The code wins the space; its kind, whole, goes beside it,
                else on the line under it, else only in its label. */}
            <span
              data-code-line=""
              className="ident shrink-0 whitespace-nowrap font-medium"
            >
              {code.at(-1)}
            </span>
            {kind?.at === "beside" ? (
              <span data-kind="" className={cn("whitespace-nowrap", soft)}>
                {kind.word}
              </span>
            ) : null}
            {registered && !tight ? (
              <CircleCheck
                size={12}
                strokeWidth={2.25}
                aria-hidden
                className="ml-auto shrink-0 self-center"
              />
            ) : watching && !tight ? (
              <Bell
                size={11}
                fill="currentColor"
                aria-hidden
                className="ml-auto shrink-0 self-center"
              />
            ) : null}
          </div>
        ) : null}
        {kind?.at === "below" ? (
          <div data-kind="" className={cn("whitespace-nowrap", soft)}>
            {kind.word}
          </div>
        ) : null}
        {clock ? (
          <div className={cn("tnum truncate", soft)}>{clock}</div>
        ) : null}
        {where ? (
          <div
            data-place-line=""
            className={cn("overflow-hidden whitespace-nowrap", soft)}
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
  style,
  width = null,
  large = false,
  nav,
}: {
  entry: Lane<BlockEntry>;
  /** The week's words are 14px (`largeWords`). */
  large?: boolean;
  nav?: NavProps;
  height: number;
  style: CSSProperties;
  /** Its width in px, for what the time line can fit; null before it's measured. */
  width?: number | null;
}) {
  // Whole lines only: its label, then its time.
  const face: BlockFace =
    large && entry.lanes === 1 ? LARGE_FACE : { pad: "roomy", small: false };
  const { rows, pad } = blockFit(height, faceLine(face, blockLinePx()));
  const [label = null, clock = null] = wholeLines(
    [
      entry.label,
      clockLabel(
        entry.start,
        entry.end,
        width === null ? null : width / scaleOf(face).char,
        14,
      ),
    ],
    rows,
  );
  return (
    <WithTooltip label="Edit this block">
      <button
        type="button"
        onClick={() => openBlock(entry.blockId)}
        aria-label={blockLabel(entry)}
        // The label is the person's own words: autocapture skips it
        // (docs/ANALYTICS.md "Privacy").
        data-private=""
        {...nav}
        className={cn(
          "press-ink stripes absolute z-[1] flex flex-col justify-start overflow-hidden border border-hairline bg-panel px-1.5 text-left text-muted",
          sizeClass(face),
          RADIUS.block,
        )}
        style={{ ...style, paddingBlock: pad }}
      >
        {label ? <div className="truncate font-medium">{label}</div> : null}
        {clock ? <div className="tnum truncate">{clock}</div> : null}
      </button>
    </WithTooltip>
  );
}

/**
 * What a "+N" block says, top to bottom, in a block this wide and `rows` lines
 * tall at each size: its first class named and the rest counted, "MATH240 +1",
 * or the count on its own line under the name. Where the count fits neither
 * way, the name alone; where the name doesn't fit one line, it takes two
 * ("CMSC" over "351 +1"), as `codeLines` does. Its words never start with "+".
 * `code` null: no class in it (blocks only), no words. `colors` is how many
 * dots go after the count, kept only where they fit beside it.
 */
export function moreLines(
  code: string | null,
  n: number,
  width: number | null,
  rowsIn: (face: BlockFace) => number,
  colors = 0,
): { lines: string[]; face: BlockFace; dots: boolean } {
  const none = {
    lines: [],
    face: { pad: "roomy", small: false } as const,
    dots: false,
  };
  if (code === null) return none;
  const count = `+${n - 1}`;
  const beside = [`${code} ${count}`];
  // Its name and count, beside each other or under, in each of a block's
  // faces, the dots after the count; then without them; then its name alone.
  const [dept, number] = [code.slice(0, 4), code.slice(4)];
  const tries: { lines: string[]; dots: boolean }[][] =
    n > 1
      ? [
          [
            { lines: beside, dots: colors > 0 },
            { lines: [code, count], dots: colors > 0 },
          ],
          [{ lines: beside, dots: false }],
          [{ lines: [code], dots: false }],
          [{ lines: [dept, `${number} ${count}`], dots: false }],
          [{ lines: [dept, number], dots: false }],
        ]
      : [
          [{ lines: [code], dots: false }],
          [{ lines: [dept, number], dots: false }],
        ];
  for (const ways of tries)
    for (const face of FACES)
      for (const { lines, dots } of ways) {
        const room = faceRoom(face, width);
        if (
          lines.length <= rowsIn(face) &&
          moreWidths(lines, dots ? colors : 0).every(
            (w) => room === null || w <= room,
          )
        )
          return { lines, face, dots };
      }
  return none;
}

/** The most dots a "+N" block draws: past these they're a texture. */
const MORE_DOTS = 3;

/** A "+N" block's lines in 12px px, its dots (6px, 2px apart) after the last. */
function moreWidths(lines: readonly string[], dots: number): number[] {
  return lines.map(
    (line, i) =>
      line.length * CODE_CHAR +
      (dots > 0 && i === lines.length - 1 ? 4 + dots * 8 : 0),
  );
}

/**
 * How many whole lines of `line` px a block `height` px tall (its time's
 * height, as `blockFit` takes it) holds above a walk's badge in its
 * bottom-right corner, inside its 1px border and its padding.
 */
export function rowsAboveBadge(height: number, line: number): number {
  const box = Math.max(8, height - 2);
  const { pad } = blockFit(height, line);
  return Math.max(0, Math.floor((box - 2 - BADGE_SIZE - pad + 0.5) / line));
}

/**
 * Whether a walk's badge fits a block's bottom-right corner without moving or
 * covering a word, and how many of the block's lines, top first, it keeps. A
 * line in the badge's band stays where it fits beside the badge (`beside` px),
 * else it and those under it go whole. The badge needs its block's first line
 * above it, and every line of the code (the first `needed`); else it isn't
 * drawn and every line stays: the walk is in Problems.
 */
export function fitBadge(
  widths: readonly number[],
  needed: number,
  above: number,
  beside: number | null,
): { badge: boolean; keep: number } {
  if (above < 1) return { badge: false, keep: widths.length };
  let keep = 0;
  for (const [i, w] of widths.entries()) {
    if (i >= above && beside !== null && w > beside) break;
    keep += 1;
  }
  return keep >= needed
    ? { badge: true, keep }
    : { badge: false, keep: widths.length };
}

/**
 * A class's block's lines at its size, and whether a
 * walk's badge (`badge`) fits its corner (`fitBadge`).
 */
export function classBlockText(
  entry: Lane<ClassEntry>,
  width: number | null,
  height: number,
  badge: boolean,
  /** The week's words are 14px (`largeWords`); only a class alone in its lane has the room. */
  large = false,
): {
  /** Its code's lines: one, or two in the narrowest lanes; none where none fits. */
  code: string[];
  kind: { word: string; at: "beside" | "below" } | null;
  clock: string | null;
  where: string | null;
  face: BlockFace;
  /** Its padding top and bottom, in px. */
  padY: number;
  badge: boolean;
} {
  const line = blockLinePx();
  const place = entry.online
    ? "Online"
    : [entry.building, entry.room].filter(Boolean).join(" ");
  const { lines: written, face } =
    large && entry.lanes === 1
      ? { lines: [entry.courseCode], face: LARGE_FACE }
      : codeLines(entry.courseCode, width);
  const room = faceRoom(face, width);
  const drawn = faceLine(face, line);
  // Whole lines only: the code first, then its time, then its place, each
  // drawn only where the block's height holds it.
  const { rows, pad: padY } = blockFit(height, drawn);
  const code = rows >= written.length ? written : [];
  // Its kind whole, beside the code or on the line under it (`kindPlace`).
  const kind =
    entry.meetingKind === "discussion" || entry.meetingKind === "lab"
      ? // Under a code in two lines, the time matters more than the kind.
        kindPlace(
          entry.meetingKind,
          code.length === 1 ? entry.courseCode : null,
          room,
          rows,
        )
      : null;
  const below = kind?.at === "below" ? 1 : 0;
  // A place is whole or not drawn.
  const [clock = null, where = null] = wholeLines(
    [
      clockLabel(entry.start, entry.end, room, 0),
      fitsPlace(place, room) ? place || null : null,
    ],
    code.length > 0 ? rows - code.length - below : 0,
  );
  if (!badge) return { code, kind, clock, where, face, padY, badge: false };
  const lines = [
    ...code.map((part) => part.length * CODE_CHAR),
    ...(kind?.at === "below" ? [kind.word.length * KIND_CHAR] : []),
    ...(clock ? [sansWidth(clock)] : []),
    ...(where ? [sansWidth(where)] : []),
  ];
  const fit = fitBadge(
    lines,
    Math.max(1, code.length),
    rowsAboveBadge(height, drawn),
    width === null ? null : faceRoom(face, width - BADGE_ROOM),
  );
  const after = fit.keep - code.length - below;
  return {
    code,
    // A kind under the code goes whole where the badge would meet it.
    kind: below && fit.keep < 2 ? null : kind,
    clock: after >= 1 ? clock : null,
    where: after >= (clock ? 2 : 1) ? where : null,
    face,
    padY,
    badge: fit.badge,
  };
}

/** A "+N" block's lines at its size, and whether a walk's badge fits it. */
export function moreBlockText(
  entry: MoreEntry,
  width: number | null,
  height: number | null,
  badge: boolean,
): { lines: string[]; face: BlockFace; dots: boolean; badge: boolean } {
  const line = blockLinePx();
  const first = entry.items.find((e) => e.kind === "class");
  const colors = moreColors(entry).length;
  const { lines, face, dots } = moreLines(
    first ? first.courseCode : null,
    entry.items.length,
    width,
    (f) =>
      height === null
        ? Number.POSITIVE_INFINITY
        : blockFit(height, faceLine(f, line)).rows,
    colors,
  );
  if (!badge || height === null) return { lines, face, dots, badge: false };
  // Its name and its count both stay, or the badge isn't drawn.
  const fit = fitBadge(
    moreWidths(lines, dots ? colors : 0),
    lines.length,
    rowsAboveBadge(height, faceLine(face, line)),
    width === null ? null : faceRoom(face, width - BADGE_ROOM),
  );
  return { lines, face, dots, badge: fit.badge };
}

/** The colors a "+N" block's dots draw: its first few classes', in order. */
function moreColors(entry: MoreEntry): ClassEntry["color"][] {
  return entry.items
    .flatMap((e) => (e.kind === "class" ? [e.color] : []))
    .slice(0, MORE_DOTS);
}

/**
 * Side-by-side classes too narrow to name, as one block that counts them
 * ("ENGL393 +1"; `foldLanes`). On the neutral surface, since a tint says one
 * course: each class it holds is a dot in its own color, after the count. A
 * click lists them, each opening its course (a block, its form).
 */
export function MoreBlock({
  entry,
  style,
  width = null,
  height = null,
  badge = false,
  onOpenCourse,
  nav,
}: {
  entry: Lane<MoreEntry>;
  style: CSSProperties;
  /** Its size in px, for what its words fit; null before it's measured. */
  width?: number | null;
  height?: number | null;
  /** A walk's badge is drawn in its bottom-right corner (`TravelBadge`). */
  badge?: boolean;
  onOpenCourse: (courseCode: ClassEntry["courseCode"]) => void;
  nav?: NavProps;
}) {
  const [open, setOpen] = useState(false);
  const n = entry.items.length;
  const names = entry.items.map((e) =>
    e.kind === "class" ? e.courseCode : e.label,
  );
  const { lines, face, dots } = moreBlockText(entry, width, height, badge);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <WithTooltip label={names.join(", ")}>
        <PopoverTrigger
          render={
            <button
              type="button"
              data-private=""
              data-more={n}
              // What it holds, for a walk's test to find its classes.
              data-holds={entry.items
                .map((e) =>
                  e.kind === "class"
                    ? `${e.sectionKey}@${e.start}-${e.end}`
                    : e.key,
                )
                .join(" ")}
              aria-label={moreLabel(entry)}
              {...nav}
              className={cn(
                "press-ink absolute z-[1] flex flex-col items-start justify-start overflow-hidden border border-hairline-strong bg-raised font-medium text-fg",
                PAD_CLASS[face.pad],
                sizeClass(face),
                RADIUS.block,
              )}
              style={{
                ...style,
                paddingBlock: blockFit(
                  height ?? 0,
                  faceLine(face, blockLinePx()),
                ).pad,
              }}
            />
          }
        >
          {lines.map((line, i) => (
            <span key={line} className="flex items-center gap-1">
              <span data-code-line="" className="ident whitespace-nowrap">
                {line}
              </span>
              {dots && i === lines.length - 1 ? (
                <span aria-hidden="true" className="flex gap-0.5">
                  {moreColors(entry).map((color, n) => (
                    <span
                      // biome-ignore lint/suspicious/noArrayIndexKey: two classes can share a color
                      key={n}
                      data-more-dot=""
                      className={cn("size-1.5", RADIUS.dot)}
                      style={dotStyle(color)}
                    />
                  ))}
                </span>
              ) : null}
            </span>
          ))}
        </PopoverTrigger>
      </WithTooltip>
      <PopoverContent
        className="w-64 p-1"
        side="right"
        aria-label="Classes at this time"
      >
        <div className={GLIDE_GROUP}>
          <GlideFill />
          {entry.items.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                setOpen(false);
                if (item.kind === "class") onOpenCourse(item.courseCode);
                else openBlock(item.blockId);
              }}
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
        </div>
      </PopoverContent>
    </Popover>
  );
}

const OverlapIcon = PROBLEM_ICON.overlap;

function ghostWords(entry: GhostEntry): string {
  const words = [entry.instructors || "Instructor TBA"];
  if (entry.full) words.push("full");
  if (entry.overlaps)
    words.push(`overlaps ${entry.overlapsWith ?? "another class"}`);
  return words.join(" · ");
}

/**
 * Another section of the open course (SPEC §3.3): a dashed outline on paper,
 * with its section number and the one thing that matters about it: Full, what
 * it overlaps, or who teaches it. The overlap mark stays in ink while weighing
 * a choice.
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
  const eastern = useEasternLabel();
  const merged = entry.sectionCodes.length > 1;
  // In the 12px text's px, as the label measures its words.
  const label = ghostLabel(entry, width === null ? null : width / textScale());
  const name = entry.overlapsWith;
  const words = name ? `Overlaps ${name}` : "Overlaps";
  const line = blockLinePx();
  // In a phone column the proposal occupies the class's lane. Keep both
  // codes whole and the count that says there's a choice behind this tap.
  const codesFit = (available: number, counted: boolean) =>
    counted && label.count
      ? ghostCountFits(label.text, label.count, available)
      : label.text.length * CODE_CHAR <= available;
  // Whether a face draws its code whole with the class it overlaps (and the
  // count, when `counted`).
  const holds = (candidate: BlockFace, counted: boolean) => {
    const room = faceRoom(candidate, width);
    if (room === null) return true;
    let available = room;
    if (entry.overlaps) {
      if (name && name.length * CODE_CHAR > room) return false;
      const { rows } = blockFit(height, faceLine(candidate, line));
      if (rows < 2) return false;
      // Allow for the Problems mark when the word won't fit.
      if (
        !fitsPlace(words, room) &&
        !(rows >= 3 && fitsPlace("Overlaps", room))
      )
        available -= candidate.small ? 12 / SMALL.char : 16;
    }
    return codesFit(available, counted);
  };
  const holdsCode = (candidate: BlockFace) => {
    const room = faceRoom(candidate, width);
    return room === null || label.text.length * CODE_CHAR <= room;
  };
  // Its own code at 12px wherever it fits (10px only for a block too small
  // for that, docs/RULES.md §4). The count gives way first, then the class
  // it overlaps, to the mark and then to nothing: all of them are in its
  // label, its tooltip and the picker.
  const big = FACES.filter((f) => !f.small);
  const small = FACES.filter((f) => f.small);
  const face: BlockFace = big.find((f) => holds(f, true)) ??
    big.find((f) => holds(f, false)) ??
    big.find(holdsCode) ??
    small.find(holdsCode) ?? { small: true, pad: "tight" };
  const narrow =
    width !== null && width / textScale() < 4 * CODE_CHAR + PAD.roomy;
  const room = faceRoom(face, width);
  const whole = (text: string) =>
    room === null || text.length * CODE_CHAR <= room;
  const written = fitsPlace(words, room);
  const about = entry.overlaps
    ? written
      ? words
      : name && whole(name)
        ? name
        : "Overlaps"
    : entry.full
      ? "Full"
      : label.instructor
        ? entry.instructors || "Instructor TBA"
        : null;
  const { rows, pad } = blockFit(height, faceLine(face, line));
  // At the smaller face the mark and its gap shrink with the type.
  const markWidth = face.small ? 12 / SMALL.char : 16;
  const stacked =
    rows >= 3 && name && about === name && fitsPlace("Overlaps", room);
  const mark =
    entry.overlaps &&
    !stacked &&
    (!written || rows < 2) &&
    (room === null || room >= 4 * CODE_CHAR + markWidth);
  const first = entry.previewCode ?? entry.sectionCodes[0] ?? "";
  const codes =
    mark && room !== null && label.text.length * CODE_CHAR + markWidth > room
      ? first
      : label.text;
  const [text = null, detail = null] = wholeLines(
    [
      whole(codes) ? codes : null,
      about && (about === name || fitsPlace(about, room)) ? about : null,
    ],
    rows,
  );
  // Neither the class nor the word fits, and the mark has no room beside
  // the code: it says "overlaps" alone, under it.
  const markAlone =
    entry.overlaps &&
    !mark &&
    !stacked &&
    text !== null &&
    !detail &&
    rows >= 2;
  const more =
    codes === label.text ? label.count : `+${entry.sectionCodes.length - 1}`;
  const count =
    text &&
    more &&
    ghostCountFits(text, more, mark && room !== null ? room - markWidth : room)
      ? more
      : null;
  const body = (
    <>
      {text ? (
        <div
          className={cn("flex items-baseline gap-1", face.small && "gap-0.5")}
        >
          {mark ? (
            <OverlapIcon
              aria-hidden="true"
              className={cn(
                "size-3 shrink-0 self-center",
                face.small && "size-2.5",
              )}
            />
          ) : null}
          {/* The code must read: it never gives way to "×3". */}
          <span
            data-code-line=""
            data-ghost-section=""
            className="ident shrink-0 whitespace-nowrap font-medium"
          >
            {text}
          </span>
          {count ? (
            <span className="tnum whitespace-nowrap opacity-80">{count}</span>
          ) : null}
        </div>
      ) : null}
      {stacked ? <div className="opacity-80">Overlaps</div> : null}
      {markAlone ? (
        <OverlapIcon
          aria-hidden="true"
          className={cn("mt-0.5 size-3 shrink-0", face.small && "size-2.5")}
        />
      ) : null}
      {detail ? (
        <div
          className={cn(
            "whitespace-nowrap",
            detail === name ? "ident font-medium" : "opacity-80",
          )}
        >
          {detail}
        </div>
      ) : null}
    </>
  );
  const className = cn(
    "press-ink absolute z-10 flex flex-col justify-start overflow-hidden border text-left text-xs transition-colors duration-(--dur-quick)",
    RADIUS.block,
    narrow ? "px-0" : PAD_CLASS[face.pad],
    face.small && "text-2xs",
    "fade-in-0 animate-in duration-(--dur-base) ease-out",
    entry.previewed ? "z-20 border-solid" : "border-dashed",
  );
  const boxStyle = {
    ...style,
    ...(entry.previewed ? tintStyle(entry.color) : ghostStyle(entry.color)),
    paddingBlock: pad,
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
  // compares sections the way the pointer does. Only a pointer that moves onto
  // it: when the page moves under a still one (a phone's drawer coming down to
  // half), the browser says the pointer entered whatever is under it now.
  const show = (byPointer = false) => {
    if (useUi.getState().previewSection !== entry.sectionKey)
      setPreview(entry.sectionKey, byPointer);
  };
  const hide = () => {
    if (useUi.getState().previewSection === entry.sectionKey) setPreview(null);
  };
  const hover = {
    // A finger isn't passing by: its tap shows the section in the list too.
    onPointerMove: (e: PointerEvent) => show(hovers(e)),
    onPointerLeave: hide,
    onFocus: () => show(),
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
            <span>{ghostAction(entry, shown)}</span>
            {entry.dates ? (
              <span className="tnum opacity-70">
                Meets {formatDateSpan(entry.dates)}
              </span>
            ) : null}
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
        className={cn("w-80 max-w-(--available-width) py-1", POPUP_SCROLL)}
        side="bottom"
        aria-label={`Sections of ${parsed.courseCode}`}
      >
        <div className="px-4 py-1 text-muted text-xs">Pick a section</div>
        <RowList divided>
          {entry.sectionCodes.map((sectionCode) => {
            const key = sectionKey(parsed.courseCode, sectionCode);
            const times = entry.when[sectionCode] ?? [];
            const dates = entry.datesOf[sectionCode];
            const clashes = entry.conflicts[sectionCode] ?? [];
            return (
              <ListRow
                key={sectionCode}
                onPointerMove={(e) => {
                  if (useUi.getState().previewSection !== key)
                    setPreview(key, hovers(e));
                }}
                onPointerLeave={() => {
                  if (useUi.getState().previewSection === key) setPreview(null);
                }}
              >
                <button
                  type="button"
                  className={cn("block w-full text-left", ROW_COVER)}
                  onClick={() =>
                    switchSection(parsed.courseCode, sectionCode, "ghost")
                  }
                >
                  <span className="flex flex-wrap items-baseline gap-x-2">
                    <span className="ident font-medium text-sm">
                      {sectionCode}
                    </span>
                    <SeatWords seats={seats} sectionKey={key} />
                  </span>
                  <span className="tnum block overflow-hidden text-muted text-xs">
                    <PhraseLine
                      phrases={[
                        ...times.map((time, i) =>
                          eastern && i === times.length - 1
                            ? `${time}\u00a0ET`
                            : time,
                        ),
                        ...(dates ? [formatDateSpan(dates)] : []),
                      ]}
                    />
                  </span>
                  {clashes.length ? (
                    <span className="flex items-center gap-1 text-warn text-xs">
                      <OverlapIcon
                        aria-hidden="true"
                        className="size-3 shrink-0"
                      />
                      Overlaps {listWords(clashes)}
                    </span>
                  ) : null}
                </button>
              </ListRow>
            );
          })}
        </RowList>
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
      <span className="font-medium">
        {c.walkMinutes === null
          ? messageToText(verdictMessage(c))
          : walkPhrase({
              minutes: c.walkMinutes,
              gap: c.gapMinutes,
              verdict: c.verdict,
            })}
      </span>
      <span className="opacity-70">
        {c.from.building} to {c.to.building}
        {math ? ` · ${formatFeet(math.distanceFeet)} at ${math.mph} mph` : ""}
        {touch ? "" : " · click for details"}
      </span>
    </span>
  );
}

/**
 * The tight and not-enough walks into a class whose pills don't fit their gap:
 * one badge in the class's bottom-right corner, the worst walk's icon in the
 * tone Problems gives it (docs/RULES.md), never on the class's words. Its name
 * and tooltip say every walk into the class; a click opens the walk's details
 * (a list of them, for several), and a tap shows the same words in a card, with
 * the way to each one's details.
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
                "z-[2] cursor-pointer",
                BADGE_TONE[verdict],
                selected && "ring-2 ring-ring",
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
            "tnum flex h-5 items-center gap-1 whitespace-nowrap border bg-raised px-1.5 text-xs shadow-xs",
            RADIUS.control,
            PILL_TONE[c.verdict],
            selected && "ring-2 ring-ring",
          )}
        >
          <Icon size={10} aria-hidden="true" />
          {known ? `${c.walkMinutes} min` : null}
        </span>
      </button>
    </WithTooltip>
  );
}
