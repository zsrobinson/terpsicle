import { cn } from "cn";
import { RADIUS } from "~/ui/radius";
// Why a generated plan ranks where it does, one preference at a time: its
// 0–1 score as a short bar beside the plain number behind it (SPEC §3.9).

/** A factor's score as a short bar: fuller is better. */
export function ScoreBar({ score }: { score: number }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative h-1 w-5 shrink-0 overflow-hidden bg-hairline-strong",
        RADIUS.mark,
      )}
    >
      <span
        className={cn("absolute inset-y-0 left-0 bg-muted", RADIUS.mark)}
        style={{
          width: `${Math.round(Math.min(1, Math.max(0, score)) * 100)}%`,
        }}
      />
    </span>
  );
}
