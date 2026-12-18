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
import { openBlock } from "~/features/blocks/actions";
import { meetingKindWords } from "~/features/course-details/words";
import { switchSection } from "~/features/schedule/actions";
import { modKey } from "~/lib/shortcuts";
import { useUi } from "~/state/ui-store";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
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
import { ghostStyle, removedStyle, ringStyle, tintStyle } from "./tint";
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

/** One letter of the calendar's 12px mono, in px. */
const CODE_CHAR = 7.3;

/**
 * A block's side padding and border, both sides, in px: 6px a side; 4px
 * where only that keeps the code on one line (a phone's day); 2px in a lane
 * that has to stack it.
 */
const PAD = { roomy: 14, snug: 10, tight: 4 } as const;

function blockPad(code: string, width: number | null): keyof typeof PAD {
  if (width === null) return "roomy";
  const word = code.length * CODE_CHAR;
  if (word + PAD.roomy <= width) return "roomy";
  if (word + PAD.snug <= width) return "snug";
  return width < 4 * CODE_CHAR + PAD.roomy ? "tight" : "roomy";
}

const PAD_CLASS = { roomy: "px-1.5", snug: "px-1", tight: "px-0.5" } as const;

/**
 * What a walk's badge takes from its block's head row, in px: the badge
 * (`BADGE_SIZE`, 1px in from the block's edge) and a 4px gap before it.
 */
const BADGE_ROOM = BADGE_SIZE + 5;

/**
 * A course code in `room` px, in whole parts only: on
 * one line where it fits; else its department over its number ("CMSC" /
 * "330"), each part whole, in two rows; else nothing, never the number
 * alone: the block keeps its colour, and its label and tooltip name it. A
 * lane too narrow for 12px shows no words rather than smaller ones.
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
  return [];
}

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
  if (typeof document === "undefined") return BLOCK_LINE_REM * 16;
  const rem = Number.parseFloat(
    getComputedStyle(document.documentElement).fontSize,
  );
  return BLOCK_LINE_REM * (rem > 0 ? rem : 16);
}

/**
 * How many whole lines of `line` px a block `height` px tall holds, and its
 * padding top and bottom: 6px where two lines fit inside that; a shorter
 * block gives its padding to its words before it drops one. A block draws
 * 2px shorter than its time (`laneStyle`), never under 8px. Half a pixel
 * short still counts (layout rounding).
 */
export function blockFit(
  height: number,
  line: number,
  border = 1,
): { rows: number; pad: number } {
  const inner = Math.max(8, height - 2) - 2 * border;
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
 * Where a class's kind goes, whole ("'Dis': no cut
 * words anywhere"): beside its code where both fit one line ("CMSC330
 * Discussion"); else on its own line under the code where the block has
 * that line and the word fits it; else not at all, and its tooltip, label
 * and details say it. Never a short form or a piece of the word.
 */
export function kindPlace(
  kind: keyof typeof KIND_WORDS,
  code: readonly string[],
  courseCode: string,
  width: number | null,
  rows: number,
  pad: number,
): { word: string; at: "beside" | "below" } | null {
  const word = KIND_WORDS[kind];
  if (code.length === 0) return null;
  if (width === null) return { word, at: "beside" };
  const long = word.length * KIND_CHAR;
  // After the code and its 4px gap.
  if (
    code.length === 1 &&
    long <= width - pad - courseCode.length * CODE_CHAR - 4
  )
    return { word, at: "beside" };
  if (rows >= code.length + 1 && long <= width - pad)
    return { word, at: "below" };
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
  const roomy = width === null || width >= 66;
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
  nav,
}: {
  entry: Lane<ClassEntry>;
  height: number;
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
  const { code, kind, clock, where, pad, padY } = classBlockText(
    entry,
    width,
    height,
    badge,
  );
  const tight = pad === "tight";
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
          "absolute z-[1] flex flex-col justify-start overflow-hidden border text-left text-xs transition-colors duration-(--dur-quick)",
          RADIUS.block,
          PAD_CLASS[pad],
          // In the course's own hue (`tintStyle`'s `--tw-ring-color`).
          (selected || changed) && "ring-2",
        )}
        style={{
          ...style,
          ...tintStyle(entry.color),
          ...(selected || changed ? ringStyle(entry.color) : null),
          paddingBlock: padY,
        }}
      >
        {head ? (
          <div className="flex items-baseline gap-1">
            {/* The code wins the space; its kind, whole, goes beside it,
                else on the line under it, else only in its label. */}
            <CodeLines code={code} className="font-medium" />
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
  nav,
}: {
  entry: Lane<BlockEntry>;
  nav?: NavProps;
  height: number;
  style: CSSProperties;
  /** Its width in px, for what the time line can fit; null before it's measured. */
  width?: number | null;
}) {
  // Whole lines only: its label, then its time.
  const { rows, pad } = blockFit(height, blockLinePx());
  const [label = null, clock = null] = wholeLines(
    [entry.label, clockLabel(entry.start, entry.end, width, 14)],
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
          "stripes absolute z-[1] flex flex-col justify-start overflow-hidden border border-hairline bg-panel px-1.5 text-left text-muted text-xs",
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
 * What a "+N" block says, top to bottom, in `room` px and `rows` lines:
 * its first class named and the rest counted, "MATH240 +1", or "CMSC" /
 * "351 +2" where it's narrow, as a phone's lanes do (a 30px block at 768px read only "+2"); a code's parts are whole
 *, and the count goes beside the name's last line or under it, never
 * first. Where the count doesn't fit beside or under the name, the name
 * alone (the block's label and tooltip count them); where not even the
 * name fits (one line in a lane narrower than the code), no words, as a
 * class's block too narrow for its code. Its words never start with
 * "+", nor are a bare number. `code` null: no class in it (blocks only),
 * no words.
 */
export function moreLines(
  code: string | null,
  n: number,
  room: number | null,
  rows: number,
): string[] {
  // No line's room (a section drawn over it, `textRoom`), or no class.
  if (rows < 1 || code === null) return [];
  const fits = (text: string) =>
    room === null || text.length * CODE_CHAR <= room;
  const dept = code.slice(0, 4);
  const number = code.slice(4);
  const count = `+${n - 1}`;
  const ways =
    n > 1
      ? [
          [`${code} ${count}`],
          [dept, `${number} ${count}`],
          [code, count],
          [dept, number, count],
          [code],
          [dept, number],
        ]
      : [[code], [dept, number]];
  return ways.find((lines) => lines.length <= rows && lines.every(fits)) ?? [];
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
 * Whether a walk's badge fits a block's bottom-right corner without
 * moving or covering a word (a badge on the
 * first line pushed "STAT" / "400" down from "CMSC" / "351" beside it
 * at 1024px), and how many of the block's lines, top first, it keeps. The
 * text keeps its top; a line in the badge's band stays where it fits
 * beside the badge (`beside` px), else it and those under it go whole.
 * The badge needs its block's first line above it, and every line of the
 * code (the first `needed`); else it isn't drawn and every line stays:
 * the walk is in Problems.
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
  entry: ClassEntry,
  width: number | null,
  height: number,
  badge: boolean,
  line: number = blockLinePx(),
): {
  code: string[];
  kind: { word: string; at: "beside" | "below" } | null;
  clock: string | null;
  where: string | null;
  pad: keyof typeof PAD;
  /** Its padding top and bottom, in px. */
  padY: number;
  badge: boolean;
} {
  const place = entry.online
    ? "Online"
    : [entry.building, entry.room].filter(Boolean).join(" ");
  // Two classes side by side on a narrow day (a wide sidebar, a phone):
  // "CMSC" over "330" reads where "CMSC3" wouldn't.
  const side = blockPad(entry.courseCode, width);
  const pad = PAD[side];
  const stacked =
    width !== null && width < entry.courseCode.length * CODE_CHAR + pad;
  // Whole lines only: the code first, then its time, then its place, each
  // drawn only where the block's height holds it.
  const { rows, pad: padY } = blockFit(height, line);
  const code = codeLines(
    entry.courseCode,
    width === null ? null : width - pad,
    rows,
  );
  // Its kind whole, beside the code or on the line under it (`kindPlace`).
  const kind =
    entry.meetingKind === "discussion" || entry.meetingKind === "lab"
      ? kindPlace(entry.meetingKind, code, entry.courseCode, width, rows, pad)
      : null;
  const below = kind?.at === "below" ? 1 : 0;
  // A lane that stacks the code has no room for a place worth reading, and
  // a place is whole or not drawn.
  const [clock = null, where = null] = wholeLines(
    [
      clockLabel(entry.start, entry.end, width, pad),
      stacked || !fitsPlace(place, width === null ? null : width - pad)
        ? null
        : place || null,
    ],
    rows - code.length - below,
  );
  if (!badge)
    return { code, kind, clock, where, pad: side, padY, badge: false };
  const lines = [
    ...code.map((c) => c.length * CODE_CHAR),
    ...(kind?.at === "below" ? [kind.word.length * KIND_CHAR] : []),
    ...(clock ? [sansWidth(clock)] : []),
    ...(where ? [sansWidth(where)] : []),
  ];
  const fit = fitBadge(
    lines,
    code.length,
    rowsAboveBadge(height, line),
    width === null ? null : width - pad - BADGE_ROOM,
  );
  const after = fit.keep - code.length - below;
  return {
    code,
    // A kind under the code goes whole where the badge would meet it.
    kind: below && fit.keep < code.length + 1 ? null : kind,
    clock: after >= 1 ? clock : null,
    where: after >= (clock ? 2 : 1) ? where : null,
    pad: side,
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
  line: number = blockLinePx(),
): { lines: string[]; badge: boolean } {
  const first = entry.items.find((e) => e.kind === "class");
  const lines = moreLines(
    first ? first.courseCode : null,
    entry.items.length,
    width === null ? null : width - 4,
    height === null ? Number.POSITIVE_INFINITY : blockFit(height, line).rows,
  );
  if (!badge || height === null) return { lines, badge: false };
  // Its name and its count both stay, or the badge isn't drawn.
  const fit = fitBadge(
    lines.map((l) => l.length * CODE_CHAR),
    lines.length,
    rowsAboveBadge(height, line),
    width === null ? null : width - 4 - BADGE_ROOM,
  );
  return { lines, badge: fit.badge };
}

/**
 * Side-by-side classes too narrow to name, as one block that counts them
 * ("+2"; `foldLanes`): never a blank coloured lozenge.
 * A click lists them, each opening its course (a block, its form).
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
  const n = entry.items.length;
  const names = entry.items.map((e) =>
    e.kind === "class" ? e.courseCode : e.label,
  );
  const label = `${entry.alone ? n : `${n} more`} at this time: ${names.join(", ")}`;
  const first = entry.items.find((e) => e.kind === "class");
  const { lines } = moreBlockText(entry, width, height, badge);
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
                "absolute z-[1] flex flex-col items-start justify-start overflow-hidden border border-hairline-strong bg-raised px-0.5 font-medium text-fg text-xs",
                RADIUS.block,
              )}
              style={{
                ...style,
                ...(first ? tintStyle(first.color) : null),
                paddingBlock: blockFit(height ?? 0, blockLinePx()).pad,
              }}
            />
          }
        >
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
        <div className={GLIDE_GROUP}>
          <GlideFill />
          {entry.items.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() =>
                item.kind === "class"
                  ? onOpenCourse(item.courseCode)
                  : openBlock(item.blockId)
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
        </div>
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
 * Another section of the open course (SPEC §3.3): a dashed outline on
 * paper, with its section number and the one thing that matters about it:
 * Full, what it overlaps, or who teaches it. Under the pointer it takes the
 * course's fill: this is what you'd get. Overlaps is words only: it's a
 * choice being weighed, so no red (DESIGN §5).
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
  // Its code whole before its padding: "0301" cut by the edge reads as
  // another section.
  const narrow = width !== null && width < 4 * CODE_CHAR + PAD.roomy;
  const room = width === null ? null : width - (narrow ? 2 : PAD.roomy);
  const whole = (text: string) =>
    room === null || text.length * CODE_CHAR <= room;
  const overlaps = `Overlaps ${entry.overlapsWith ?? ""}`.trim();
  const about = entry.full
    ? "Full"
    : entry.overlaps
      ? fitsPlace(overlaps, room)
        ? overlaps
        : "Overlaps"
      : label.instructor
        ? entry.instructors || "Instructor TBA"
        : null;
  const { rows, pad } = blockFit(height, blockLinePx());
  const [text = null, detail = null] = wholeLines(
    [
      whole(label.text) ? label.text : null,
      about && fitsPlace(about, room) ? about : null,
    ],
    rows,
  );
  const count =
    text && label.count && whole(`${text} ${label.count}`) ? label.count : null;
  const body = (
    <>
      {text ? (
        <div className="ident flex items-baseline gap-1 font-medium">
          {/* The code must read: it never gives way to "×3". */}
          <span
            data-code-line=""
            data-ghost-section=""
            className="shrink-0 whitespace-nowrap"
          >
            {text}
          </span>
          {count ? (
            <span className="whitespace-nowrap font-normal opacity-80">
              {count}
            </span>
          ) : null}
        </div>
      ) : null}
      {detail ? (
        <div className="whitespace-nowrap opacity-80">{detail}</div>
      ) : null}
    </>
  );
  const className = cn(
    "absolute z-10 flex flex-col justify-start overflow-hidden border text-left text-xs transition-colors duration-(--dur-quick)",
    RADIUS.block,
    narrow ? "px-0" : "px-1.5",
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
        <div className={GLIDE_GROUP}>
          <GlideFill />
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
                    if (useUi.getState().previewSection !== key)
                      setPreview(key);
                  }}
                  onPointerLeave={() => {
                    if (useUi.getState().previewSection === key)
                      setPreview(null);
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
        </div>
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
 * gap: one badge in the class's bottom-right corner, part of its block, the
 * worst walk's icon in the tone Problems gives it (docs/RULES.md,
 * T9; the 2px gap marks read as gridlines), filled
 * so it reads at 1920 (round 15), never on the class's words. Its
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
