import { cn } from "cn";
import { useEffect, useState } from "react";

// A number recomputed (docs/PRODUCT-MODEL.md §5, row 3): credits, seats, a
// GPA, a count. Only the digits that changed roll, up when the number went
// up and down when it went down, on `--dur-quick`, in tabular figures so
// nothing beside it shifts. The first value drawn is simply there, and once
// a roll has played it's plain text again: one text node, read and found as
// the words it is. Reduce Motion changes it at once (styles.css).

/** Longer than the roll (`--dur-quick`): where no animation ends, as under Reduce Motion. */
const ROLL_MS = 400;

interface Roll {
  from: string;
  direction: "up" | "down";
}

export function Digits({
  className,
  ...props
}: (
  | {
      value: number;
      /** How the number reads: `(n) => n.toFixed(2)` for a GPA. */
      format?: (value: number) => string;
    }
  | {
      /**
       * Words holding a number, already written ("13–16 credits"): its
       * digits roll, and which way follows its last number.
       */
      text: string;
    }
) & { className?: string }) {
  const text =
    "text" in props ? props.text : (props.format ?? String)(props.value);
  const value = "text" in props ? lastNumber(props.text) : props.value;

  // What was drawn last, and the roll a change starts (React's way to
  // derive state from a prop: set while rendering, before it paints).
  const [shown, setShown] = useState({ text, value });
  const [roll, setRoll] = useState<Roll | null>(null);
  if (shown.text !== text) {
    setShown({ text, value });
    setRoll({
      from: shown.text,
      direction: value >= shown.value ? "up" : "down",
    });
  }
  useEffect(() => {
    if (!roll) return;
    const done = setTimeout(() => setRoll(null), ROLL_MS);
    return () => clearTimeout(done);
  }, [roll]);

  if (!roll) return <span className={cn("tnum", className)}>{text}</span>;

  const chars = [...text];
  const was = [...roll.from];
  return (
    <span
      className={cn("tnum inline-flex", className)}
      onAnimationEnd={(e) => {
        if (e.target !== e.currentTarget) setRoll(null);
      }}
    >
      {chars.map((char, i) => {
        // Counted from the right, where the ones stay the ones.
        const place = chars.length - i;
        const prior = was[was.length - place];
        // Only digits roll; a word that changed beside them is simply there.
        const rolled = prior !== undefined && prior !== char && /\d/.test(char);
        return (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: a place in the number
            key={i}
            data-rolled={rolled ? roll.direction : undefined}
            className={cn(
              "inline-block whitespace-pre",
              rolled &&
                (roll.direction === "up"
                  ? "animate-digit-up"
                  : "animate-digit-down"),
            )}
          >
            {char}
          </span>
        );
      })}
    </span>
  );
}

/** "13–16 credits" → 16: the number a change is read by. */
function lastNumber(text: string): number {
  const numbers = text.match(/\d+(?:\.\d+)?/g);
  return numbers ? Number(numbers[numbers.length - 1]) : 0;
}
