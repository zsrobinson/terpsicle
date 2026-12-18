import { cn } from "cn";
import type { ReactNode } from "react";

/** The result line's leading (`leading-4`). */
export const PHRASE_LINE_PX = 16;

/**
 * Phrases joined by " · ", wrapping only between whole phrases (docs/RULES.md,
 * R-E): "Fits my / schedule" broke one at the 360px sidebar. Each separator leads its phrase in a 12px slot, and the line is
 * pulled 12px left inside a box that clips there, so the separator of a
 * phrase that starts a line is out of sight: no line starts or ends on one.
 */
export function PhraseLine({
  phrases,
  lines,
  room,
}: {
  phrases: readonly ReactNode[];
  /** At most this many lines, the rest out of sight (a held bar's). */
  lines?: number;
  /**
   * Words on their way: their place at the end of the line, kept and unseen,
   * so the line is as tall before they come as after.
   */
  room?: string;
}) {
  return (
    <span
      data-phrase-line=""
      className={cn("-ml-3 flex flex-wrap", lines && "overflow-hidden")}
      style={lines ? { maxHeight: lines * PHRASE_LINE_PX } : undefined}
    >
      {phrases.map((phrase, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: phrases are positional
        <span key={i} data-phrase="" className="whitespace-nowrap">
          {/* The dot centred in its slot, as much room on each side: a
              no-break space before it and the slot's rest after it read as
              a double space after "·" ("Schedule ·  /
              schedule"). The spaces are for a screen reader; the slot's
              line trims them. */}
          <span data-phrase-sep="" className="inline-block w-3 text-center">
            {i > 0 ? " · " : null}
          </span>
          {phrase}
        </span>
      ))}
      {room ? (
        <span
          aria-hidden="true"
          data-room={room}
          className="invisible whitespace-nowrap pl-3 before:content-[attr(data-room)]"
        />
      ) : null}
    </span>
  );
}
