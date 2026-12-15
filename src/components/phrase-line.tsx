import { cn } from "cn";
import type { ReactNode } from "react";

/** The result line's leading (`leading-4`). */
export const PHRASE_LINE_PX = 16;

/**
 * Phrases joined by " · ", wrapping only between whole phrases (docs/RULES.md,
 * R-E): "Fits my / schedule" broke one at the 360px sidebar (review round
 * 10). Each separator leads its phrase in a 12px slot, and the line is
 * pulled 12px left inside a box that clips there, so the separator of a
 * phrase that starts a line is out of sight: no line starts or ends on one.
 */
export function PhraseLine({
  phrases,
  lines,
}: {
  phrases: readonly ReactNode[];
  /** At most this many lines, the rest out of sight (a held bar's). */
  lines?: number;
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
          <span className="inline-block w-3">{i > 0 ? "\u00a0· " : null}</span>
          {phrase}
        </span>
      ))}
    </span>
  );
}
