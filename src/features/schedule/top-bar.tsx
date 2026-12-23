import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { AppBar } from "~/components/app-bar";
import { ProblemsSlot, ProblemsStatus } from "~/components/workbench/status";
import { SCHEDULE_PATH } from "~/core/routing";
import { ScheduleShare } from "~/features/share/schedule-share";
import { SaveDot, usePlanSaveState } from "~/features/sync/save-dot";
import { useCatalog } from "~/state/catalog-store";
import { useCampus } from "~/state/data-hooks";
import {
  useActiveTerm,
  useCurrentPlan,
  usePlanProblemsState,
  useProblemCounts,
  useTermCatalog,
} from "~/state/hooks";
import { changesQuery, seatsQuery } from "~/state/query/catalog";
import { usePublishedSource } from "~/state/query/published";
import { useShare } from "~/state/share-store";
import { useUi } from "~/state/ui-store";
import { Skeleton } from "~/ui/skeleton";
import { openTab } from "./actions";
import { useCatalogFailure } from "./catalog-error";
import { PlansMenu } from "./plans-menu";
import { tabById } from "./tabs";
import { TermSlot } from "./term-slot";

// The scheduler's bar (SPEC §2): the one bar (~/components/app-bar.tsx) with
// the term and its schedules as the context, the problem count as its status,
// then the save dot and Share. The schedules (tabs, the phone's plans control
// or the shared pill) come from the shell. Each slot has its final size from
// the first paint, so nothing moves as the term's data arrives.
//
// Below `lg` there's no room for the term and even one tab, so a tablet has
// the phone's one control for both (./plans-menu), by CSS.

/**
 * Gone on a tablet while a shared link is open: there's no room for "Save"
 * and Close beside them, which they drew over. The rail's Problems button
 * has the same count, and a shared schedule has nothing of yours to save.
 * By the head script's mark, so the first paint is the last.
 */
const SHARED_FOLD = "contents md:max-lg:[:root[data-boot-shared]_&]:hidden";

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
  const { term: activeTerm, termId } = useActiveTerm();
  const restored = useUi((s) => s.restored);
  // Where the shell gave the plan tabs (not a phone's menu, nor a shared
  // plan's pill), a narrow desktop has the one control instead.
  const sharing = useShare((s) => s.shared !== null);
  // Decided before the terms are in: waiting on them drew a desktop's term
  // switcher at 768px first, then this, 170px left (review round 17).
  const narrow = !compact && term !== null && plans !== null && !sharing;
  return (
    <AppBar
      current="schedule"
      heading
      compact={compact}
      feedback="schedule"
      pathname={SCHEDULE_PATH}
      context={
        <>
          {term === null ? null : (
            <TermSlot
              // The picker drawn: the terms in, and this browser's own
              // term read (./term-switcher).
              filled={activeTerm !== undefined && restored}
              // The term list is in (e2e/header-first-paint.spec.ts holds
              // this browser's saved term back until it is).
              data-terms={activeTerm !== undefined ? "" : undefined}
              className={narrow ? "max-lg:hidden" : undefined}
            >
              <div className="flex h-full w-full min-w-0 items-center">
                {term}
              </div>
            </TermSlot>
          )}
          {/* As tall as the plan tabs from the first paint, so the row
              doesn't grow (and its tabs drop) as they arrive. */}
          <div className="@container flex h-7 min-w-0 flex-1 items-center">
            {narrow ? (
              <>
                <div className="flex min-w-0 flex-1 items-center lg:hidden">
                  {termId ? (
                    <PlansMenu termId={termId} />
                  ) : (
                    // As the control draws itself till its term is in.
                    <Skeleton className="h-4 w-32" />
                  )}
                </div>
                <div className="flex min-w-0 flex-1 items-center max-lg:hidden">
                  {plans}
                </div>
              </>
            ) : (
              plans
            )}
          </div>
        </>
      }
      share={<ScheduleShare />}
      save={(phone) => (
        <span className={SHARED_FOLD}>
          <ScheduleSaveDot phone={phone} />
        </span>
      )}
      status={
        <span className={SHARED_FOLD}>
          <ProblemsButton />
        </span>
      }
    />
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

/**
 * Whether what the problem count stands on is all in: the plan's seats
 * and its term's changes (or their failure), and the campus where the plan
 * has a section placed. Before, the count could still change: "4
 * problems", then "5" as the seats came (review round 8), so the bar holds
 * it as checking until then.
 */
function useProblemsInputsIn(): boolean {
  const current = useCurrentPlan();
  const termId = current?.termId ?? null;
  const catalog = useTermCatalog(termId);
  const source = usePublishedSource((s) => s.source);
  const seatsHash = catalog?.manifest?.seats?.hash;
  const changesHash = catalog?.manifest?.changes?.hash;
  // Watched, never fetched: the catalog loads them; a failure ends the wait.
  // With nothing to watch, a key that matches no query.
  const seatsFailed = useQuery({
    ...seatsQuery(source, termId ?? "", seatsHash ?? ""),
    enabled: false,
  }).isError;
  const changesFailed = useQuery({
    ...changesQuery(source, termId ?? "", changesHash ?? ""),
    enabled: false,
  }).isError;
  const placed = current?.plan.courses.some((c) => c.sectionCode !== null);
  const campus = useCampus(false).state;
  if (!current || !catalog) return true;
  const seatsIn = !seatsHash || catalog.seats !== null || seatsFailed;
  const changesIn = !changesHash || catalog.changes !== null || changesFailed;
  const campusIn = !placed || campus === "ready" || campus === "error";
  return Boolean(seatsIn && changesIn && campusIn);
}

/** The problem count, which opens the Problems tab. */
function ProblemsButton() {
  const state = usePlanProblemsState();
  const counts = useProblemCounts();
  const empty = useCurrentPlan()?.plan.courses.length === 0;
  // Never a number that changes as the rest comes in.
  const inputsIn = useProblemsInputsIn();
  // The term's courses didn't load: the canvas says so, and there's nothing
  // to check the schedule against.
  const failed = useCatalogFailure() !== null;
  return (
    <ProblemsSlot>
      {failed ? null : (
        <ProblemsStatus
          counts={counts}
          checking={!empty && (state.checking || !inputsIn)}
          shortcut={tabById("problems").shortcut}
          onOpen={() => openTab("problems", "click")}
        />
      )}
    </ProblemsSlot>
  );
}
