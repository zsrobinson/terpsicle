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
import { useCatalog } from "~/state/catalog-store";
import {
  useActiveTerm,
  useCreditsLabel,
  useCurrentPlan,
  usePlanProblemsState,
  useProblemCounts,
} from "~/state/hooks";
import { useShare } from "~/state/share-store";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { openTab } from "./actions";
import { useCatalogFailure } from "./catalog-error";
import { PlansMenu } from "./plans-menu";
import { tabById } from "./tabs";
import { TermSlot } from "./term-slot";

// The scheduler's bar (SPEC §2): the family bar (~/components/app-bar.tsx)
// with the term and plans as its context; the save dot (as in Four-year's
// and Todo's bars), credits and the problem count as its status; and Share.
// The middle (tabs, the phone's plans control or the shared pill) comes from
// the shell. Each slot has its final size from the first paint, so nothing
// in the bar moves as the term's data arrives (docs/PRODUCT-MODEL.md §2.2).
//
// Below `lg` a desktop's bar hasn't the room for the term switcher and even
// one plan tab beside the product menu and the status (review round 3: at
// 768px "Plan A" ran 19px under the problem count): it takes the phone's one
// control for both (./plans-menu), by CSS, so the bar is the same from its
// first paint at every width. The context is a size container, so that
// control drops the term's tag, then the term, as its room runs out.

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
  const { termId } = useActiveTerm();
  // Where the shell gave the plan tabs (not a phone's menu, nor a shared
  // plan's pill), a narrow desktop has the one control instead.
  const sharing = useShare((s) => s.shared !== null);
  const narrow =
    !compact && term !== null && plans !== null && !sharing && termId;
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
            <TermSlot className={narrow ? "max-lg:hidden" : undefined}>
              {/* Its hover is the bar's gliding fill, as its neighbours'
                  is (M1): a list of one. The group fills the slot, so its
                  box is the slot's from the first frame, whatever the
                  switcher inside it is drawing (a skeleton, then the pill). */}
              <div
                className={cn(
                  "flex h-full w-full min-w-0 items-center",
                  GLIDE_GROUP,
                )}
              >
                <GlideFill deep />
                {term}
              </div>
            </TermSlot>
          )}
          {compact || term === null ? null : (
            <Slash className={narrow ? "max-lg:hidden" : undefined} />
          )}
          {/* As tall as the plan tabs from the first paint, so the row
              doesn't grow (and its tabs drop) as they arrive. */}
          <div className="@container flex h-8 min-w-0 flex-1 items-center">
            {narrow ? (
              <>
                <div className="flex min-w-0 flex-1 items-center lg:hidden">
                  <PlansMenu termId={termId} />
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
  // Below 1680px the named product tabs, term, plan tabs, the problem count
  // and Share fill the bar (e2e/header-tabs.spec.ts), and the Courses
  // panel's header already says "N courses · N credits"
  // (QA2; docs/decisions.md, "Crowded bars give their context the room").
  // From there, a slot "18 credits" fits, held while the plan loads.
  return (
    <CreditsSlot className="w-24 max-[1680px]:hidden">
      <CreditsStatus label={useCreditsLabel()} />
    </CreditsSlot>
  );
}

/** The problem count, which opens the Problems tab (~/components/workbench/status). */
function ProblemsButton({ compact }: { compact: boolean }) {
  const { checking } = usePlanProblemsState();
  const counts = useProblemCounts();
  // An empty plan has nothing to check: "No problems" on a first visit is
  // noise beside the two ways to start. The rail's Problems tab stays.
  const empty = useCurrentPlan()?.plan.courses.length === 0;
  // The term's courses didn't load, so there's nothing to check them
  // against: the canvas says so, with Try again, and the slot stays empty
  // rather than shimmer as if a count were coming.
  const failed = useCatalogFailure() !== null;
  return (
    // Its place is kept on an empty plan too, so nothing moves when the
    // first course comes: "No problems" at its widest, the glyph's below
    // 1536px, where the term's plans need the room (as for the credits),
    // and its words are its name and in its tooltip (ProblemsSlot).
    <ProblemsSlot compact={compact} wordsFrom="2xl">
      {empty || failed ? null : (
        <ProblemsStatus
          counts={counts}
          checking={checking}
          compact={compact}
          wordsFrom="2xl"
          shortcut={tabById("problems").shortcut}
          onOpen={() => openTab("problems", "click")}
        />
      )}
    </ProblemsSlot>
  );
}
