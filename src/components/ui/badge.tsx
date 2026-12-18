import { cn } from "cn";
import type { ComponentProps } from "react";

// A count or a status beside a row or a title ("5 problems"): 20px tall,
// meta size, a tag's 6px corner. Its color comes from the caller's tone
// class; at rest it's the hover surface.

export function Badge({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      data-slot="badge"
      className={cn(
        "inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden whitespace-nowrap rounded-md border border-transparent bg-hover px-1.5 font-medium text-xs [&>svg]:pointer-events-none [&>svg]:size-3!",
        className,
      )}
      {...props}
    />
  );
}
