import { cn } from "cn";
import { Fragment, type ReactNode } from "react";

/** The result line's leading (`leading-4`). */
export const PHRASE_LINE_PX = 16;

/**
 * Phrases joined by " · ", wrapping only between whole phrases (docs/RULES.md,
 * R-E): "Fits my / schedule" broke one at the 360px sidebar. Each separator leads its phrase in a 12px slot, and the line is
 * pulled 12px left inside a box that clips there, so the separator of a
 * phrase that starts a line is out of sight: no line starts or ends on one.
 *
 * A phrase given as a list wraps as one, its separators drawn the same
 * ("W 4pm–4:50pm · fits": what's said of a fact stays with it).
 */
export function PhraseLine({
  phrases,
  lines,
  room,
}: {
  phrases: readonly (ReactNode | readonly ReactNode[])[];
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
          {(Array.isArray(phrase) ? phrase : [phrase]).map((part, j) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: and so are its parts
            <Fragment key={j}>
              <Separator first={i === 0 && j === 0} />
              {part}
            </Fragment>
          ))}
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

/**
 * A phrase that can outgrow its line ("with CMSC420 + PHIL140 + …"): on a
 * line of its own it wraps at its own spaces, so whatever in it can't break
 * is marked `whitespace-nowrap`.
 */
export function WrappingPhrase({ children }: { children: ReactNode }) {
  return (
    // The line's width less the separator's slot, which is out of sight.
    <span className="inline-block max-w-[calc(100%-0.75rem)] whitespace-normal align-top">
      {children}
    </span>
  );
}

/**
 * The dot centred in its slot, as much room on each side: a no-break space
 * before it and the slot's rest after it read as a double space after "·"
 * ("Schedule ·  / schedule"). The spaces are for a screen reader; the
 * slot's line trims them.
 */
function Separator({ first }: { first: boolean }) {
  return (
    <span data-phrase-sep="" className="inline-block w-3 text-center">
      {first ? null : " · "}
    </span>
  );
}
