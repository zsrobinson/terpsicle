import { useEffect, useRef } from "react";
import type { RailTab } from "~/core/schema";
import { focusToReplace } from "~/lib/shortcuts";
import { useUi } from "~/state/ui-store";

// Kept out of ~/components/panel so pages outside the scheduler (Chat) can use the
// panel pieces without the scheduler's stores.

/**
 * Focuses an element when the shell asks this tab to (e.g. `/` focuses the
 * search box): `const ref = useFocusRequest("search")`. Asked by the search
 * shortcut, it also selects what's there.
 */
export function useFocusRequest(tab: RailTab) {
  const ref = useRef<HTMLInputElement>(null);
  const request = useUi((s) => s.focusRequest);
  useEffect(() => {
    if (request?.tab !== tab) return;
    if (request.replace) focusToReplace(ref.current);
    else ref.current?.focus();
  }, [request, tab]);
  return ref;
}
