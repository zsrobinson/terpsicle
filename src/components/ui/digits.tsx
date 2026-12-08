import { cn } from "cn";
import { useRef } from "react";

// A number recomputed (docs/PRODUCT-MODEL.md §5, row 3): credits, seats, a
// GPA, a count. Only the digits that changed roll, up when the number went
// up and down when it went down, on `--dur-quick`, in tabular figures so
// nothing beside it shifts. The first value drawn is simply there. Screen
// readers get the whole number once, not a digit at a time; Reduce Motion
// changes it at once (styles.css).

export function Digits({
  value,
  format = String,
  className,
}: {
  value: number;
  /** How the number reads: `(n) => n.toFixed(2)` for a GPA. */
  format?: (value: number) => string;
  className?: string;
}) {
  const text = format(value);
  const last = useRef({ value, text });
  const before = last.current;
  // Read during render, so the roll is decided with the new value; kept for
  // the next one.
  const direction = value >= before.value ? "up" : "down";
  last.current = { value, text };
  const chars = [...text];
  const was = [...before.text];
  return (
    <span className={cn("tnum inline-flex", className)}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className="inline-flex">
        {chars.map((char, i) => {
          // Counted from the right, where the ones stay the ones.
          const place = chars.length - i;
          const prior = was[was.length - place];
          const rolled = prior !== undefined && prior !== char;
          return (
            <span
              key={`${place}:${char}`}
              data-rolled={rolled ? direction : undefined}
              className={cn(
                "inline-block",
                rolled &&
                  (direction === "up"
                    ? "animate-digit-up"
                    : "animate-digit-down"),
              )}
            >
              {char}
            </span>
          );
        })}
      </span>
    </span>
  );
}
