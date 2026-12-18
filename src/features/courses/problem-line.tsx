import { cn } from "cn";
import { useLayoutEffect, useRef, useState } from "react";
import { MessageText } from "~/components/message-text";
import { PROBLEM_ICON } from "~/components/problem-icons";
import type { Message, ProblemKind, Severity } from "~/core/schema";
import { TONE_TEXT } from "~/lib/emphasis";
import { Skeleton } from "~/ui/skeleton";
import { severityTone } from "./problem-words";

// A placed course's problems, on one line of its row in Courses, and its
// overlaps on its row in Register. Wrapped, the line took one to three lines
// a row and broke inside a phrase ("Tight / connection from CMSC330"). So
// each phrase is whole or not shown: the ones that don't fit give way to
// "+2 more", and stay where a screen reader still reads them.

export interface Phrase {
  words: Message;
  severity: Severity;
  /** Draws its kind's icon before the words. */
  kind?: ProblemKind;
}

export function ProblemLine({
  phrases,
  worst,
  checking,
  empty = "No problems",
  quiet = false,
}: {
  phrases: readonly Phrase[];
  /** The line's color (its separators and "+N more"): the worst problem's. */
  worst: Severity | null;
  /** Still working them out: a line of text's skeleton, the same height. */
  checking: boolean;
  /** What it says with no problems, if not "No problems". */
  empty?: string;
  /** All muted: what it says no longer needs doing (a registered section). */
  quiet?: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const moreRef = useRef<HTMLSpanElement>(null);
  // How many phrases sit past the line's end, and the room their count takes.
  const [hidden, setHidden] = useState(0);
  const [room, setRoom] = useState(0);
  // Right after the last phrase that shows, not off at the line's end.
  const [at, setAt] = useState(0);
  // What it says, as a key: the phrases are a new array on every render.
  const said = phrases.map((p) => JSON.stringify(p.words)).join("|");

  // Before paint: the line is measured and settled the frame it shows.
  // biome-ignore lint/correctness/useExhaustiveDependencies: measured again when what it says, the room for "+N more" or the checking changes
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const items = [...el.querySelectorAll<HTMLElement>("[data-phrase]")];
      const top = items[0]?.offsetTop ?? 0;
      const shown = items.filter((i) => i.offsetTop <= top);
      const over = items.length - shown.length;
      const last = shown.at(-1);
      setHidden(over);
      setAt(last ? last.offsetLeft + last.offsetWidth + 4 : 0);
      setRoom(over > 0 ? (moreRef.current?.offsetWidth ?? 0) + 4 : 0);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [said, room, checking]);

  if (checking)
    return (
      <span
        data-row-line=""
        data-problem-line=""
        className="flex h-4 items-center"
      >
        <Skeleton className="h-2.5 w-2/5" />
      </span>
    );
  if (phrases.length === 0)
    return (
      <span
        data-row-line=""
        data-problem-line=""
        className="block h-4 text-faint text-xs"
      >
        {empty}
      </span>
    );
  return (
    <span
      ref={ref}
      data-row-line=""
      data-problem-line=""
      // One line's height; a phrase that wraps past it is out of sight
      // whole, never cut, and still read by a screen reader.
      className={cn(
        "relative flex h-4 flex-wrap overflow-hidden text-xs",
        quiet ? "text-muted" : worst && TONE_TEXT[severityTone(worst)],
      )}
      style={{ paddingRight: room }}
    >
      {phrases.map(({ words, severity, kind }, i) => {
        const Icon = kind && PROBLEM_ICON[kind];
        return (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: problems keep their order
            key={i}
            data-phrase=""
            // Whole: its separator leads it, so a line never ends on one.
            className={cn("whitespace-nowrap", i > 0 && "ml-1")}
          >
            {i > 0 ? "· " : null}
            <span
              className={quiet ? undefined : TONE_TEXT[severityTone(severity)]}
            >
              {Icon ? (
                <Icon
                  aria-hidden="true"
                  className="mr-1 inline-block size-3 align-[-2px]"
                />
              ) : null}
              <MessageText message={words} />
            </span>
          </span>
        );
      })}
      <span
        ref={moreRef}
        aria-hidden="true"
        data-more=""
        className={cn(
          "absolute top-0 whitespace-nowrap",
          hidden === 0 && "invisible",
        )}
        style={{ left: at }}
      >
        · +{Math.max(hidden, 1)} more
      </span>
    </span>
  );
}
