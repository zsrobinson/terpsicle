import { cn } from "cn";
import type { ReactNode } from "react";
import { AppBar } from "~/components/app-bar";
import { CreditsStatus, ProblemsStatus } from "~/components/workbench/status";
import { SCHEDULE_PATH } from "~/core/routing";
import { ScheduleShare } from "~/features/share/schedule-share";
import { SyncStatusSlot } from "~/features/sync/status-view";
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

// The scheduler's bar (SPEC §2): the family bar (~/components/app-bar.tsx)
// with the term and plans as its context; sync (the sync slot, as in Plan's
// and Todo's bars), credits and the problem count as its status; and Share.
// The middle (tabs, the phone's plans control or the shared pill) comes from
// the shell.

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
          {term}
          {compact || term === null ? null : <Slash />}
          <div className="flex min-w-0 flex-1 items-center">{plans}</div>
        </>
      }
      share={<ScheduleShare />}
      status={
        <>
          <SyncStatusSlot compact={compact} />
          <OfflineNote compact={compact} />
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
 * The only sign of being offline with saved data (SPEC §3.13, DESIGN §5):
 * quiet words, no banner. With nothing saved, the calendar's place shows
 * the error and a retry instead (catalog-error.tsx).
 */
function OfflineNote({ compact }: { compact: boolean }) {
  const offline = useCatalog(
    (s) => s.network === "offline" && s.terms !== null,
  );
  if (!offline) return null;
  return (
    <span role="status" className="text-faint text-xs">
      {compact ? "Offline" : "Offline · showing saved data"}
    </span>
  );
}

function Credits() {
  // Below 1536px the product tabs, term, plan tabs and Share fill the bar,
  // and the Courses panel's header already says "N courses · N credits"
  // (QA2; docs/decisions.md, "Crowded bars give their context the room").
  return (
    <div className="hidden 2xl:flex">
      <CreditsStatus label={useCreditsLabel()} />
    </div>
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
  if (empty) return null;
  return (
    <ProblemsStatus
      counts={counts}
      checking={checking}
      compact={compact || narrow}
      shortcut={tabById("problems").shortcut}
      onOpen={() => openTab("problems", "click")}
    />
  );
}
