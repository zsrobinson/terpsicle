import { useEffect } from "react";
import { readFrame, rememberFrame } from "~/lib/boot-hints";
import { useActiveTerm, useClassesUnderWay } from "~/state/hooks";
import { type PhoneView, useUi } from "~/state/ui-store";
import { useWorkspace } from "~/state/workspace-store";

// Its own small module: the phone drawer's switch reads it without loading
// the calendar's.

/**
 * What a phone's calendar opens on, Day or Week. Planning is about the week:
 * a term that isn't under way opens on it, so a section added on a Tuesday
 * shows where it landed. While a term's classes are on, the question is
 * what's next today, and it opens on the day. Whichever someone picks wins,
 * in every term, and is kept on this device (`UiPrefs.calendarView`).
 */
export function phoneViewFor(
  picked: PhoneView | null,
  classesUnderWay: boolean,
): PhoneView {
  return picked ?? (classesUnderWay ? "day" : "week");
}

/**
 * A phone's view now. Until the pick and the term's dates have loaded, it's
 * what this browser last showed (the frame snapshot), so the loading frame
 * and the calendar after it are the same one.
 */
export function usePhoneView(): PhoneView {
  const picked = useUi((s) => s.calendarView);
  const hydrated = useWorkspace((s) => s.hydrated);
  const { termId } = useActiveTerm();
  const underWay = useClassesUnderWay(termId);
  if (picked) return picked;
  if (!hydrated || underWay === null) return readFrame().phoneView ?? "week";
  return phoneViewFor(null, underWay);
}

/** Keeps what a phone's calendar shows for the next first paint. */
export function useRememberPhoneView(view: PhoneView | null): void {
  useEffect(() => {
    if (view === null) return;
    const phoneView = view === "day" ? view : undefined;
    if (readFrame().phoneView !== phoneView) rememberFrame({ phoneView });
  }, [view]);
}
