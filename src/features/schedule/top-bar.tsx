import { cn } from "cn";
import type { ReactNode } from "react";
import { AppBar } from "~/components/app-bar";
import {
  CreditsSlot,
  CreditsStatus,
  ProblemsSlot,
  ProblemsStatus,
} from "~/components/workbench/status";
import { SCHEDULE_PATH } from "~/core/routing";
import { ScheduleShare } from "~/features/share/schedule-share";
import { SaveDot, usePlanSaveState } from "~/features/sync/save-dot";
import { useMediaQuery } from "~/hooks/use-media-query";
import { useCatalog } from "~/state/catalog-store";
import {
  useCreditsLabel,
  useCurrentPlan,
  usePlanProblemsState,
  useProblemCounts,
} from "~/state/hooks";
import { openTab } from "./actions";
import { tabById } from "./tabs";
import { TermSlot } from "./term-slot";

// The scheduler's bar (SPEC §2): the family bar (~/components/app-bar.tsx)
// with the term and plans as its context; the save dot (as in Four-year's
// and Todo's bars), credits and the problem count as its status; and Share.
// The middle (tabs, the phone's plans control or the shared pill) comes from
// the shell. Each slot has its final size from the first paint, so nothing
// in the bar moves as the term's data arrives (docs/PRODUCT-MODEL.md §2.2).

export function TopBar({
  term,
  plans,
  compact = false,
}: {
  /** The term switcher; null where `plans` holds the term too (a phone). */
  term: ReactNode;
  plans: ReactNode;
  compact?: boolean;
}) {
  return (
    <AppBar
      current="schedule"
      heading
      compact={compact}
      feedback="schedule"
      pathname={SCHEDULE_PATH}
      context={
        <>
          {term === null ? null : <TermSlot>{term}</TermSlot>}
          {compact || term === null ? null : <Slash />}
          {/* As tall as the plan tabs from the first paint, so the row
              doesn't grow (and its tabs drop) as they arrive. */}
          <div className="flex h-8 min-w-0 flex-1 items-center">{plans}</div>
        </>
      }
      share={<ScheduleShare />}
      save={(phone) => <ScheduleSaveDot phone={phone} />}
      status={
        <>
          {compact ? null : <Credits />}
          <ProblemsButton compact={compact} />
        </>
      }
    />
  );
}

function Slash({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn("text-faint", className)}>
      /
    </span>
  );
}

/**
 * Plan sync's save dot. Being cut off from the catalog counts as offline
 * too: signed in, the dot's hollow ring is the bar's one sign of it (§6.1;
 * the panels' "Offline · seats as of …" lines date what's shown). Signed
 * out, changes are saved in this browser either way, and the dot says so.
 */
function ScheduleSaveDot({ phone }: { phone: boolean }) {
  const catalogOffline = useCatalog(
    (s) => s.network === "offline" && s.terms !== null,
  );
  const { state, sync, retry } = usePlanSaveState(false, !catalogOffline);
  return (
    <SaveDot state={state} sync={sync} onRetry={retry} quietWhenSaved={phone} />
  );
}

function Credits() {
  // Below 1536px the product tabs, term, plan tabs and Share fill the bar,
  // and the Courses panel's header already says "N courses · N credits"
  // (QA2; docs/decisions.md, "Crowded bars give their context the room").
  // From there, a slot "18 credits" fits, held while the plan loads.
  return (
    <CreditsSlot className="w-24 max-2xl:hidden">
      <CreditsStatus label={useCreditsLabel()} />
    </CreditsSlot>
  );
}

/**
 * Below 1024px the bar's context needs the room "No problems" takes: the
 * count is its glyph and number there, and its words are in the tooltip.
 * Asked as "narrow", so a server render (no window) draws the words.
 */
const NARROW_BAR = "(max-width: 1023.98px)";

/** The problem count, which opens the Problems tab (~/components/workbench/status). */
function ProblemsButton({ compact }: { compact: boolean }) {
  const { checking } = usePlanProblemsState();
  const counts = useProblemCounts();
  const narrow = useMediaQuery(NARROW_BAR);
  // An empty plan has nothing to check: "No problems" on a first visit is
  // noise beside the two ways to start. The rail's Problems tab stays.
  const empty = useCurrentPlan()?.plan.courses.length === 0;
  return (
    // Its place is kept on an empty plan too, so nothing moves when the
    // first course comes: "No problems" at its widest, the glyph's below
    // 1024px (ProblemsSlot).
    <ProblemsSlot compact={compact} wordsFrom="lg">
      {empty ? null : (
        <ProblemsStatus
          counts={counts}
          checking={checking}
          compact={compact || narrow}
          shortcut={tabById("problems").shortcut}
          onOpen={() => openTab("problems", "click")}
        />
      )}
    </ProblemsSlot>
  );
}
