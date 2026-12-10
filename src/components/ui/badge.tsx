import { cn } from "cn";
import type { ComponentProps } from "react";

// Rhea's badge (reference/shadcn-rhea, badge): a 20px pill of `text-xs
// font-medium` words, `px-2`, 12px icons. One badge for a count or a status
// beside a row or a title ("5 problems", "Next"), so the same fact reads the
// same everywhere (docs/RULES.md, R1). Its color comes from the caller's
// tone class; at rest it's the hover surface.

export function Badge({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      data-slot="badge"
      className={cn(
        "inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden whitespace-nowrap rounded-2xl border border-transparent bg-hover px-2 py-0.5 font-medium text-xs [&>svg]:pointer-events-none [&>svg]:size-3!",
        className,
      )}
      {...props}
    />
  );
}
