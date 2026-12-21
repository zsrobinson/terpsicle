import type { ConnectionVerdict } from "~/core/schema";
import { walkWarning } from "~/core/travel/walk-words";
import { TONE_TEXT } from "~/lib/emphasis";

/**
 * A walk's one line of words (`walkPhrase`), only its warning in color
 * ("Tight", "Not enough time"; docs/RULES.md §5): on Home and in the
 * phone's day list, beside the verdict's icon in the same tone. `brief`
 * shows the warning alone and leaves the rest to a screen reader.
 */
export function WalkWords({
  verdict,
  words,
  brief = false,
}: {
  verdict: ConnectionVerdict;
  words: string;
  brief?: boolean;
}) {
  const warning = walkWarning(verdict);
  if (!warning || !words.startsWith(warning))
    return <span className="tnum">{words}</span>;
  const rest = words.slice(warning.length);
  return (
    <span className="tnum">
      <span
        data-walk-warning=""
        className={TONE_TEXT[verdict === "tight" ? "warn" : "error"]}
      >
        {warning}
      </span>
      {brief ? <span className="sr-only">{rest}</span> : rest}
    </span>
  );
}
