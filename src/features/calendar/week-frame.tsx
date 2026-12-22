import { cn } from "cn";
import {
  type ReactNode,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import type { Day } from "~/core/schema";
import { DAY_SHORT_NAMES } from "~/core/time";
import { useEasternLabel } from "~/hooks/use-eastern-label";
import { toastsAboveStrip } from "~/lib/toasts-above-footer";
import { PANEL_HEADER_HEIGHT } from "~/ui/page-header";
import { RADIUS } from "~/ui/radius";

// The week grid's frame: day headers, an hour gutter and hour lines that
// stretch to fill the height (SPEC §2). Hour height comes from the space
// available, with a readable minimum; below that the grid scrolls. Nothing
// sits below the grid. Calendar contents (src/features/calendar) render
// through `children`, positioned with `layout`.

/** SPEC §2: the grid scrolls only when an hour would get shorter than this. */
export const MIN_HOUR_HEIGHT = 36;
/**
 * The hours' rail: 48px, wider with larger text so no hour's label is cut
 * (styles.css).
 */
const GUTTER = "var(--week-gutter)";
/**
 * The day names' row: a sidebar panel's header height, so the calendar's
 * rule and the panel's line up across the window (docs/RULES.md §2).
 */
export const DAY_HEADER_HEIGHT = PANEL_HEADER_HEIGHT;

/** The day names' own row, as a calendar with no hint room above it draws it. */
export const DAY_NAMES_HEIGHT = 34;

export interface CalendarLayout {
  days: readonly Day[];
  /** Minutes since midnight at the top and bottom of the grid (whole hours). */
  startMinute: number;
  endMinute: number;
  hourHeight: number;
  /** Pixel height of the hour grid. */
  height: number;
  /** Y offset in the grid for a clock time. */
  yOf: (minute: number) => number;
}

export interface WeekFrameProps {
  days: readonly Day[];
  /** First hour shown, in minutes since midnight. Rounded down to the hour. */
  startMinute: number;
  /** Last hour shown. Rounded up to the hour. */
  endMinute: number;
  /**
   * The hours the height fits to, when that's less than what's shown: the
   * plan's own, while a course's sections (ghosts, which come in later)
   * widen the grid. The hours keep their height and the grid grows past
   * the view instead, so nothing on it moves as they arrive; one added
   * above is scrolled past, so the lines on screen hold still.
   */
  fitStartMinute?: number;
  fitEndMinute?: number;
  minHourHeight?: number;
  /** Strips above the grid that stay while the plan does. */
  top?: ReactNode;
  /**
   * Strips over the grid's bottom: what can only be known once the
   * catalog's data is in ("No set time"). Arriving there moves nothing on
   * the week: above the grid it pushed the week 32px down (review round
   * 15), and under it it took the grid's height and the hours shrank
   * (round 16).
   */
  bottom?: ReactNode;
  /**
   * Floats over the foot of the hour grid: the hint of the moment
   * (`CanvasHint`). One coming or going never moves the grid or changes the
   * hours' height.
   */
  overlay?: ReactNode;
  /**
   * What the week is of, as a key (the plan's own sections): when it
   * changes, or the fitted hours or the view's height do, the hours fit
   * above `bottom` as it then is. A strip that comes alone later, with
   * nothing else on the week changing, floats over it instead (round 16);
   * one that comes with the class it sits under no longer covers it
   * (review round 17: ENGL393 online over ENGL101 at 6:30pm).
   */
  fitKey?: string;
  /**
   * The room `bottom` will take, held from the first frame: what the plan's
   * own snapshots say it will hold ("No set time" for a saved online
   * section), so its arrival with the catalog moves nothing.
   */
  bottomHold?: number;
  /**
   * Centered over the hour grid's visible part, right of the gutter, and
   * scrolled with nothing: an empty plan's first visit (`FirstVisit`). Only
   * its own content takes the pointer; the grid around it still does.
   */
  center?: ReactNode;
  /** Positioned over the hour grid, right of the gutter. */
  children?: (layout: CalendarLayout) => ReactNode;
  /**
   * Room under the grid, in px, for whatever covers the calendar's bottom
   * (a phone's drawer at half), so every hour can scroll above it.
   */
  bottomInset?: number;
  /**
   * Names the scroll area and makes it a Tab stop, for a week with nothing
   * on it to focus: a phone can still scroll it from the keyboard (WCAG
   * 2.1.1). A week with classes is reached through them.
   */
  emptyLabel?: string;
  /** Today, while the week's term is in session: its name has a dot. */
  today?: Day | null;
  className?: string;
}

export function hourLabel(minute: number): string {
  const hour = Math.floor(minute / 60) % 24;
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${h}${hour < 12 ? "am" : "pm"}`;
}

/** The space under and over the floating hint. */
const OVERLAY_GAP = 8;

/**
 * The room the floating hint takes past the grid's end: its height and a
 * gap above and below it, or 0 while there's none. Measured, since a
 * hint that isn't the calendar's own (Todo's) can take more than a line.
 */
function useOverlayRoom(box: HTMLDivElement | null): number {
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    if (!box) {
      setHeight(0);
      return;
    }
    const measure = () => setHeight(box.offsetHeight);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [box]);
  return height > 0 ? height + 2 * OVERLAY_GAP : 0;
}

/**
 * The hour that keeps its labels apart at the person's text size: the first
 * hangs 4px under its line and the next is centered on its own, a 16px line
 * each at the usual size (well under `MIN_HOUR_HEIGHT`); at 200% text, 56px.
 */
function labelsHourHeight(): number {
  if (typeof document === "undefined") return 0;
  const rem = Number.parseFloat(
    getComputedStyle(document.documentElement).fontSize,
  );
  return rem > 0 ? 1.75 * rem : 0;
}

/** Hour height that fills `available` px, never below the readable minimum. */
export function fitHourHeight(
  available: number,
  hours: number,
  minHourHeight = MIN_HOUR_HEIGHT,
): number {
  if (hours <= 0 || available <= 0) return minHourHeight;
  return Math.max(minHourHeight, available / hours);
}

/**
 * The scroll area's height when it was last measured: what a new week's
 * hours fit first, so one opened again isn't drawn twice. Measured again
 * before it paints.
 */
let lastViewport = 0;

export function WeekFrame({
  days,
  startMinute,
  endMinute,
  fitStartMinute = startMinute,
  fitEndMinute = endMinute,
  minHourHeight = MIN_HOUR_HEIGHT,
  top,
  bottom,
  overlay,
  fitKey = "",
  bottomHold = 0,
  center,
  children,
  bottomInset = 0,
  emptyLabel,
  today = null,
  className,
}: WeekFrameProps) {
  const start = Math.floor(startMinute / 60) * 60;
  const end = Math.max(start + 60, Math.ceil(endMinute / 60) * 60);
  const hours = (end - start) / 60;

  const eastern = useEasternLabel();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState(lastViewport);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => {
      lastViewport = el.clientHeight;
      setViewport(lastViewport);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const [overlayBox, setOverlayBox] = useState<HTMLDivElement | null>(null);
  const overlayRoom = useOverlayRoom(overlayBox);
  // The hint floats over the grid's foot and holds no room above it: the
  // week starts right under the day names, hint or none (owner, 2026-12-09:
  // "why did fixing the jumping with the status bar mean that instead we
  // have permanent whitespace above the schedule"). Its room is at the end
  // of what scrolls instead, so the last hour can scroll clear of it.
  // Fitted to the plan's hours, never to a ghost's beyond them.
  const fitStart = Math.max(start, Math.floor(fitStartMinute / 60) * 60);
  const fitEnd = Math.min(end, Math.ceil(fitEndMinute / 60) * 60);
  // The bottom strip's room, taken only as the week changes anyway.
  const bottomBox = useRef<HTMLDivElement>(null);
  const bottomStrip = useCallback((el: HTMLDivElement | null) => {
    bottomBox.current = el;
    const letGo = toastsAboveStrip(el);
    return () => {
      bottomBox.current = null;
      letGo?.();
    };
  }, []);
  const [bottomRoom, setBottomRoom] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: taken again only when these change
  useLayoutEffect(() => {
    setBottomRoom(bottomBox.current?.offsetHeight ?? 0);
  }, [fitKey, fitStart, fitEnd, viewport]);
  const bottomTaken = Math.max(bottomRoom, bottomHold);
  const available = Math.max(0, viewport - DAY_HEADER_HEIGHT - bottomTaken);
  const hourHeight = fitHourHeight(
    available,
    Math.max(1, (fitEnd - fitStart) / 60),
    Math.max(minHourHeight, labelsHourHeight()),
  );
  // A strip that comes after the week's classes (its department a moment
  // later, in the next commit) takes its room too where it would cover the
  // last of them as the week shows (review round 18: "No set time" over
  // ENGL101's 6:30pm class on first load, its last 15px under it). One
  // that covers nothing still floats, so the hours hold still (round 16).
  const hasBottom = Boolean(bottom);
  const covers = useRef({ bottom: 0, room: 0 });
  covers.current = {
    bottom:
      DAY_HEADER_HEIGHT +
      ((Math.min(end, fitEndMinute) - start) / 60) * hourHeight,
    room: bottomTaken,
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: observed again only as the strip's box comes or goes
  useLayoutEffect(() => {
    const box = bottomBox.current;
    const el = scrollRef.current;
    if (!box || !el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const height = box.offsetHeight;
      const { bottom, room } = covers.current;
      if (height <= room) return;
      if (bottom > el.scrollTop + el.clientHeight - height + 0.5)
        flushSync(() => setBottomRoom(height));
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, [hasBottom]);
  // An hour added above what was on screen (a 7am section) would push every
  // line down by its height: the view scrolls past it instead, and one
  // taken away scrolls back, before the frame paints.
  const shownStart = useRef<number | null>(null);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    const before = shownStart.current;
    shownStart.current = start;
    if (!el || before === null || before === start) return;
    el.scrollTop += ((before - start) / 60) * hourHeight;
  }, [start, hourHeight]);
  const layout = useMemo<CalendarLayout>(
    () => ({
      days,
      startMinute: start,
      endMinute: end,
      hourHeight,
      height: hours * hourHeight,
      yOf: (minute) => ((minute - start) / 60) * hourHeight,
    }),
    [days, start, end, hours, hourHeight],
  );
  const columns = `${GUTTER} repeat(${days.length}, minmax(0, 1fr))`;
  const lines = Array.from({ length: hours + 1 }, (_, i) => start + i * 60);

  return (
    <section
      aria-label="Week calendar"
      className={cn("flex h-full min-h-0 flex-col", className)}
    >
      {top}
      {eastern ? <p className="sr-only">Times are Eastern.</p> : null}
      <div
        // The hours' gutter is left of the days (styles.css, toasts).
        data-week-hours=""
        className="relative flex min-h-0 flex-1 flex-col"
      >
        <div
          ref={scrollRef}
          data-calendar-scroll=""
          {...(emptyLabel
            ? { tabIndex: 0, role: "group", "aria-label": emptyLabel }
            : {})}
          className="scroll-thin relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain"
          // Something focused on the grid scrolls clear of the sticky day
          // names and of a phone's drawer (WCAG 2.4.11).
          style={{
            scrollPaddingTop: DAY_HEADER_HEIGHT + 8,
            scrollPaddingBottom: bottomInset + 8,
          }}
        >
          {/* Each day's column is a group named for its day, so this row
              would only repeat it. */}
          <div
            aria-hidden="true"
            // Over everything on the grid, which scrolls under it. A
            // container: with large text a phone's columns are narrower than
            // a day's name and its padding, and the name takes the column.
            className="@container/days sticky top-0 z-30 grid border-hairline border-b bg-bg"
            style={{ gridTemplateColumns: columns, height: DAY_HEADER_HEIGHT }}
          >
            {/* The hours' own zone, over them, for a reader on another clock:
                the week's times are all under it. In a row a screen reader
                skips: "Times are Eastern." above says it there, once. */}
            <div className="flex items-center justify-end pr-2 text-muted text-xs">
              {eastern ? "ET" : null}
            </div>
            {days.map((day) => (
              <div
                key={day}
                data-today={day === today ? "" : undefined}
                // A day's name heads its column (Label), today's told apart
                // by its dot alone; the hours are an axis, and stay quiet.
                className="emph-label flex min-w-0 items-center gap-1.5 px-2 text-xs @max-[14rem]/days:justify-center @max-[14rem]/days:gap-0.5 @max-[14rem]/days:px-0"
              >
                {DAY_SHORT_NAMES[day]}
                {day === today ? (
                  <span className={cn("size-1.5 bg-primary", RADIUS.dot)} />
                ) : null}
              </div>
            ))}
          </div>
          <div
            className="relative grid"
            style={{ gridTemplateColumns: columns, height: layout.height }}
            data-hour-height={Math.round(hourHeight)}
          >
            <div className="relative" aria-hidden="true">
              {/* The first hour is labeled too, so the top row doesn't read as
                  padding; it hangs below its line, where the header can't
                  cover it. The last line ends the grid and has no row. */}
              {lines.slice(0, -1).map((minute, i) => (
                <span
                  key={minute}
                  className={cn(
                    "tnum absolute right-2 text-muted text-xs",
                    i === 0 ? "top-1" : "-translate-y-1/2",
                  )}
                  style={i === 0 ? undefined : { top: layout.yOf(minute) }}
                >
                  {hourLabel(minute)}
                </span>
              ))}
            </div>
            {days.map((day) => (
              <div
                key={day}
                className="border-hairline border-l"
                aria-hidden="true"
              />
            ))}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0"
              style={{ left: GUTTER }}
            >
              {lines.slice(1, -1).map((minute) => (
                <div
                  key={minute}
                  className="absolute inset-x-0 border-hairline border-t"
                  style={{ top: layout.yOf(minute) }}
                />
              ))}
            </div>
            {children ? (
              <div
                className="absolute inset-y-0 right-0"
                style={{ left: GUTTER }}
              >
                {children(layout)}
              </div>
            ) : null}
          </div>
          {bottomInset + overlayRoom > 0 ? (
            <div
              aria-hidden="true"
              data-overlay-room=""
              style={{ height: bottomInset + overlayRoom }}
            />
          ) : null}
          {/* The strip's room at the end of what scrolls, so the last hour
              can scroll clear of it: an unseen copy, its own height. */}
          {bottom ? (
            <div aria-hidden="true" className="invisible">
              {bottom}
            </div>
          ) : null}
        </div>
        {center ? (
          <div
            // Its height decides what fits (`short`), and what still doesn't
            // runs past the bottom, never up over the day names. It ends
            // where the drawer does: a padding there kept its height, and
            // WebKit only asks a container's question again when that
            // changes, so at half an iPhone kept the whole card, cut off.
            className="canvas-box pointer-events-none absolute inset-x-0 z-10 flex items-center-safe justify-center p-4"
            style={{
              top: DAY_HEADER_HEIGHT,
              bottom: bottomInset,
              paddingLeft: GUTTER,
            }}
          >
            {center}
          </div>
        ) : null}
        {/* After the grid in the page's order, as it floats over its
            foot: the calendar's first Tab stop stays the week's first class,
            and a hint's button comes after it. */}
        {overlay ? (
          <div
            ref={setOverlayBox}
            className="pointer-events-none absolute inset-x-2 z-20 flex justify-center"
            style={{
              // Over the grid's foot, above a bottom strip or a phone's
              // drawer.
              bottom: OVERLAY_GAP + bottomTaken + bottomInset,
              paddingLeft: GUTTER,
            }}
          >
            {overlay}
          </div>
        ) : null}
        {/* Over the week's bottom, never under it: in the column it took
            the grid's height as it came and every hour shrank, the result's
            calendar moving 43px at 8.8s offline (review round 16, CI). */}
        {bottom ? (
          <div
            ref={bottomStrip}
            data-bottom-strip=""
            className="absolute inset-x-0 bottom-0 z-20 bg-bg"
          >
            {bottom}
          </div>
        ) : null}
      </div>
    </section>
  );
}
