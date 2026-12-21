import { cn } from "cn";
import type { ReactNode } from "react";

/**
 * What a form says when it can't send, over its buttons. The region is
 * always here, empty or not: a screen reader hears what's added to one it
 * already knows, and often misses one that arrives with its words. `said`
 * counts the presses, so the same words said twice are read twice. Point the
 * submit button's `aria-describedby` at `id`.
 */
export function FormStatus({
  id,
  said,
  children,
}: {
  id: string;
  said: number;
  children: ReactNode;
}) {
  return (
    <div role="status" id={id} className={cn(children && "pb-4")}>
      {children ? (
        <div key={said} className="text-fg text-sm">
          {children}
        </div>
      ) : null}
    </div>
  );
}
