import { cn } from "cn";

// A state you set, drawn (docs/PRODUCT-MODEL.md §5, row 4): Registered, a
// done task. The check draws itself on the spring curve when it turns on
// and is gone at once when it turns off. Reduce Motion draws it whole
// (styles.css). Decoration: the control it sits in says whether it's on.

export function DrawnCheck({
  checked,
  size = 16,
  className,
}: {
  checked: boolean;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      data-checked={checked ? "" : undefined}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={3}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("shrink-0", className)}
    >
      <path
        d="M5 12.5l4.5 4.5L19 7"
        pathLength={1}
        strokeDasharray={1}
        className={cn(
          checked
            ? "transition-[stroke-dashoffset] duration-(--dur-base) ease-spring [stroke-dashoffset:0]"
            : "[stroke-dashoffset:1]",
        )}
      />
    </svg>
  );
}
