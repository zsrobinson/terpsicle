import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { create } from "zustand";
import type { IsoDate } from "~/core/schema";
import {
  isThisWeek,
  newYorkClock,
  shiftWeek,
  weekStartOf,
  weekTitle,
  weekTitleShort,
} from "~/core/todo";
import { useViewportFitsRem } from "~/hooks/use-viewport-rem";
import { BarTitle } from "~/ui/page-header";
import { SEGMENT, SEGMENTS } from "~/ui/segmented-control";
import { WithTooltip } from "~/ui/tooltip";

// Todo's controls in the family bar (docs/decisions.md, "One bar at the
// top"): Back, Today and Ahead as one group, the kit's segments, and the
// week they show, short ("Sep 28 – Oct 4"), which is the page's title, with
// how ELMS is under it. The sync slot sits by the bell (./elms). Adding a
// task and the week's progress are the sidebar's (the owner, 2026-09-29:
// "i'm not a big fan of everything being thrown into the top bar for
// todos").

export const TODO_PATH = "/todo";
export const TODO_CONNECT_PATH = "/todo/connect";

/** New York's date and the time, ticking each minute for "synced 14 minutes ago". */
export function useNow(): { now: number; today: IsoDate } {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return { now, today: newYorkClock(now).date };
}

/**
 * The kit's segmented group (~/ui/segmented-control), as the bars' view
 * switches draw it: one bordered group, no offset shadow. 28px tall in a
 * phone's bar too, where each control gets the bar's height to tap
 * (styles.css).
 */
// A row, not equal columns: Back and Ahead are icons beside a word.
const GROUP = cn(SEGMENTS, "inline-flex max-md:h-7");
const ARROW = cn(SEGMENT, "w-7 px-0 [&_svg]:size-4");

/**
 * How narrow, in rem, a bar can be and still hold Back, Today and Ahead
 * beside the week's dates: 320px at the default text size. Narrower (a
 * phone at large text, where every control grows too), the bar keeps the
 * dates and the page leads with the three (./phone-week).
 */
export const WEEK_NAV_REM = 20;

/** Back, Today and Ahead: links, so each week is a URL. */
export function WeekNav({
  anchor: asked,
  className,
}: {
  anchor?: IsoDate;
  className?: string;
}) {
  const { today } = useNow();
  const anchor = asked ?? today;
  const current = isThisWeek(anchor, today);
  return (
    <nav aria-label="Weeks" className={cn(GROUP, className)}>
      <WithTooltip label="Back a week" shortcut="P">
        <Link
          to={TODO_PATH}
          search={{ date: shiftWeek(anchor, -1) }}
          aria-label="Back a week"
          className={ARROW}
        >
          <ChevronLeft aria-hidden="true" />
        </Link>
      </WithTooltip>
      <WithTooltip
        label={current ? "You're on this week" : "Back to this week"}
        shortcut="T"
      >
        {current ? (
          // On this week, Today is the group's selected segment: filled,
          // as a view switch's current view is, and with nothing to do.
          // An <a> like its neighbors, so the group's borders match.
          // biome-ignore lint/a11y/useValidAnchor: a disabled link keeps its neighbors' tag and borders
          <a
            role="link"
            aria-disabled="true"
            aria-current="page"
            className={SEGMENT}
          >
            Today
          </a>
        ) : (
          <Link
            to={TODO_PATH}
            search={{}}
            // Never the router's "current" look: only this week is.
            activeOptions={{ exact: true }}
            className={SEGMENT}
          >
            Today
          </Link>
        )}
      </WithTooltip>
      <WithTooltip label="Ahead a week" shortcut="N">
        <Link
          to={TODO_PATH}
          search={{ date: shiftWeek(anchor, 1) }}
          aria-label="Ahead a week"
          className={ARROW}
        >
          <ChevronRight aria-hidden="true" />
        </Link>
      </WithTooltip>
    </nav>
  );
}

/**
 * Where Back, Today and Ahead are: in the bar beside the week's dates, or
 * leading the page (./phone-week) where the bar has no room for both. The
 * bar decides, by the room it has (`TodoBarContext`).
 */
export const useWeekNavInBar = create<{ inBar: boolean }>(() => ({
  inBar: true,
}));

/** What the bar's room holds: the week's buttons, the dates' form, ELMS's line. */
interface BarFit {
  nav: boolean;
  short: boolean;
  /** ELMS's line's room under the dates: where its fewest words fit. */
  reserve: boolean;
  /** Its words whole; where not, its fewest (`tiny`). */
  status: boolean;
}

/**
 * The widest of ELMS's line's fewest words (`tiny` in ./elms): the bar
 * holds the line's room where this fits, and only there.
 */
export const TINY_WIDEST = "Not connected";

/**
 * What fits in `room` px, in turn (review round 18: "De…" and "Syn…" at
 * 320px, "Dec 14 – Dec…" at 375 and 390): the buttons and the whole
 * dates; the buttons and the short dates; the whole dates alone; the
 * short dates alone. ELMS's line has its room only where its fewest words
 * fit (`TINY_WIDEST`), so wherever it has room it shows, whole or in its
 * fewest words, and the dates hold still as its words change; where it
 * has none, it's out of the flow and the dates sit on the bar's centre
 * line (review round 19). Nothing in the bar is cut with "…".
 */
export function fitWeekBar(sizes: {
  room: number;
  nav: number;
  gap: number;
  long: number;
  short: number;
  status: number;
  /** `TINY_WIDEST`'s width: the widest of the line's fewest words. */
  tiny: number;
}): BarFit {
  const { room, nav, gap, long, short, status, tiny } = sizes;
  const fits = (withNav: boolean, words: number) =>
    (withNav ? nav + gap : 0) + words <= room + 0.5;
  const [withNav, isShort] = fits(true, long)
    ? [true, false]
    : fits(true, short)
      ? [true, true]
      : fits(false, long)
        ? [false, false]
        : [false, true];
  const reserve = fits(withNav, tiny);
  return {
    nav: withNav,
    short: isShort,
    reserve,
    status: reserve && fits(withNav, status),
  };
}

/** The width `el`'s words take laid out on one line, past any clip. */
function wordsWidth(el: Element): number {
  const range = document.createRange();
  range.selectNodeContents(el);
  return range.getBoundingClientRect().width;
}

/** Back, Today and Ahead, then the week and how ELMS is. */
export function TodoBarContext({
  anchor: asked,
  status,
}: {
  anchor?: IsoDate;
  /** Under the week's dates: "ELMS synced 3 minutes ago". */
  status?: ReactNode;
}) {
  const { today } = useNow();
  const anchor = asked ?? today;
  // At large text (rem) the bar's controls grow too: the dates alone.
  const roomy = useViewportFitsRem(WEEK_NAV_REM);
  const box = useRef<HTMLDivElement>(null);
  const navWidth = useRef(0);
  const [fit, setFit] = useState<BarFit>({
    nav: true,
    short: false,
    reserve: true,
    status: true,
  });
  const first = weekStartOf(anchor);
  const long = weekTitle(first, today);
  const short = weekTitleShort(first, today);
  // biome-ignore lint/correctness/useExhaustiveDependencies: measured again as the words change
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const decide = () => {
      const room = el.getBoundingClientRect().width;
      // Not laid out (a test's DOM): as drawn.
      if (room <= 0) return;
      const nav = el.querySelector(":scope > nav");
      if (nav) navWidth.current = nav.getBoundingClientRect().width;
      const width = (selector: string) =>
        el.querySelector(selector)?.getBoundingClientRect().width ?? 0;
      const line = el.querySelector<HTMLElement>("[data-week-status]");
      const next = fitWeekBar({
        room,
        nav: navWidth.current,
        gap: Number.parseFloat(getComputedStyle(el).columnGap) || 0,
        long: width("[data-week-sizer=long]"),
        short: width("[data-week-sizer=short]"),
        // Its words' own width, drawn or not, cut or not: a range's box
        // runs past a box that clips them.
        status: line
          ? wordsWidth(line.querySelector("[data-line-words]") ?? line)
          : 0,
        tiny: width("[data-week-sizer=line]"),
      });
      setFit((was) =>
        was.nav === next.nav &&
        was.short === next.short &&
        was.reserve === next.reserve &&
        was.status === next.status
          ? was
          : next,
      );
      useWeekNavInBar.setState({ inBar: next.nav });
    };
    decide();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(decide);
    observer.observe(el);
    const line = el.querySelector("[data-week-status]");
    if (line) observer.observe(line);
    // Its words changing ("Loading…" to "Synced just now") keep its box
    // (`w-0 min-w-full`), so they're watched themselves.
    const words = new MutationObserver(decide);
    if (line)
      words.observe(line, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    document.fonts?.addEventListener("loadingdone", decide);
    return () => {
      words.disconnect();
      observer.disconnect();
      document.fonts?.removeEventListener("loadingdone", decide);
    };
  }, [long, short]);
  const nav = roomy && fit.nav;
  return (
    <div
      ref={box}
      className="relative flex min-w-0 flex-1 items-center gap-3 max-md:gap-2"
    >
      {nav ? <WeekNav anchor={anchor} /> : null}
      <BarTitle
        className="flex-1"
        title={
          <span className="tnum whitespace-nowrap">
            {fit.short ? short : long}
          </span>
        }
        status={
          status ? (
            <span
              data-week-status=""
              // Where the bar holds its room, always drawn: whole, or its
              // fewest words ("Not connected") where those don't fit, so
              // the dates hold still as its words change (Screens, round
              // 18: they moved 8px at 1.9s) and never sit over an unseen
              // line (review round 19: 8px off the centre line at 390).
              // Where it has no room, unseen, still read by a screen
              // reader, and out of the flow: the dates sit on the centre
              // line.
              // No part of the bar's own width either (`w-0 min-w-full`):
              // the bar folds for the dates, never for this line, which
              // shows in the room left (review round 18: "Loading your
              // deadlines…", 137px, folded the Early access chip at 1280
              // until "ELMS synced just now", 126px, brought it back).
              data-line={fit.reserve && !fit.status ? "tiny" : undefined}
              className={cn(
                "relative flex w-0 min-w-full items-center gap-1 whitespace-nowrap",
                !fit.reserve && "invisible absolute",
                // Its whole words, laid out unseen beside its fewest, add
                // nothing to the line's width.
                fit.reserve && !fit.status && "overflow-hidden",
              )}
            >
              {status}
            </span>
          ) : null
        }
      />
      {/* The dates' two forms and ELMS's settled line, unseen, for their
          widths. */}
      <span
        aria-hidden="true"
        className="emph-title pointer-events-none invisible absolute h-0 overflow-hidden whitespace-nowrap text-sm"
      >
        <span data-week-sizer="long" className="tnum">
          {long}
        </span>
        <span data-week-sizer="short" className="tnum">
          {short}
        </span>
        {/* ELMS's line's widest fewest words, drawn from an attribute,
            so it's no text of the page's. */}
        <span
          data-week-sizer="line"
          data-words={TINY_WIDEST}
          className="emph-meta tnum before:content-[attr(data-words)]"
        />
      </span>
    </div>
  );
}
