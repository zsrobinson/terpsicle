import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
} from "react";
import { AppBar } from "~/components/app-bar";
import {
  CreditsPlaceholder,
  CreditsSlot,
  CreditsStatus,
  ProblemsSizer,
  ProblemsSlot,
  ProblemsStatus,
  type SlotFill,
} from "~/components/workbench/status";
import { SCHEDULE_PATH } from "~/core/routing";
import { ScheduleShare } from "~/features/share/schedule-share";
import { SaveDot, usePlanSaveState } from "~/features/sync/save-dot";
import { crowdFolds, rememberWidth, type SlotWidth } from "~/lib/boot-hints";
import { useCatalog } from "~/state/catalog-store";
import { useCampus } from "~/state/data-hooks";
import {
  useActiveTerm,
  useCreditsLabel,
  useCurrentPlan,
  usePlanProblemsState,
  useProblemCounts,
  useTermCatalog,
  useTermCreditsLabels,
  useTermPlans,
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
      // A shared plan's bar has no tabs or plans control to decide it.
      levelHere={sharing}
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
              {/* Its hover is the bar's start's one gliding fill, which
                  slides on to the product tabs and the plans (M1). The
                  slot's box is fixed from the first frame, whatever the
                  switcher inside it is drawing (a skeleton, then the pill). */}
              <div className="flex h-full w-full min-w-0 items-center">
                {term}
              </div>
            </TermSlot>
          )}
          {compact || term === null ? null : (
            <Slash className={narrow ? "max-lg:hidden" : undefined} />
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
      save={(phone) => <ScheduleSaveDot phone={phone} />}
      status={compact ? null : <Credits />}
      // Last to arrive (it waits on the seats and changes): where it takes
      // the free room and nothing beside it moves (AppBar's `arriving`).
      arriving={<ProblemsButton compact={compact} />}
    />
  );
}

function Slash({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn("w-whole text-faint", className)}>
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
  // The first thing to give way where the bar needs the room (level 1,
  // ./bar-room): the Courses panel's header already says "N courses · N
  // credits" (QA2; docs/decisions.md, "Crowded bars give their context the
  // room").
  // From there, a slot that paints at the width the snapshot kept, or, on
  // a first visit, the "0 credits" a new plan shows, held while the plan
  // loads.
  const label = useCreditsLabel();
  const others = [...new Set(useTermCreditsLabels())];
  const slot = useRef<HTMLDivElement>(null);
  const fill: SlotFill = label === null ? "loading" : "shown";
  useRememberedWidth(slot, () => "credits", fill);
  return (
    <CreditsSlot
      ref={slot}
      fill={fill}
      // Not on a shared link's visit with no credits' width kept: its
      // count is unknown until the plan loads, and a guessed room moved
      // the bar as it came (review round 16: "00 credits" 64px, then "7
      // credits" 55px at 1440).
      className="max-md:hidden [:root[data-bar-crowd~='1']_&]:hidden [:root[data-boot-shared]:not([data-boot-credits])_&]:hidden"
    >
      {label === null ? (
        <CreditsPlaceholder />
      ) : (
        // As wide as the widest of the term's schedules' credits, unseen,
        // this one's at its end, so a switch moves nothing (R-A).
        <span className="grid min-w-0 justify-items-end *:[grid-area:1/1]">
          {others
            .filter((other) => other !== label)
            .map((other) => (
              // A flex box, so it's as tall as the label in it, not the
              // line a block's text would set (a 24px row put the slot
              // on a half pixel).
              <span key={other} aria-hidden="true" className="invisible flex">
                <CreditsStatus label={other} />
              </span>
            ))}
          <CreditsStatus label={label} />
        </span>
      )}
    </CreditsSlot>
  );
}

/**
 * Keeps what `slot` holds now in the frame snapshot as `key`'s width (0
 * where it holds nothing), so the next first paint draws the slot at it
 * (~/lib/boot-hints): not while its count loads, nor while it isn't drawn.
 */
function useRememberedWidth(
  slot: RefObject<HTMLElement | null>,
  key: () => SlotWidth,
  fill: SlotFill,
) {
  useEffect(() => {
    const box = slot.current;
    if (!box || fill === "loading") return;
    const record = () => {
      const content = box.firstElementChild;
      if (fill === "shown" && !box.checkVisibility()) return;
      if (!(content instanceof HTMLElement)) {
        rememberWidth(key(), 0);
        return;
      }
      // Its whole width, where a fixed slot cuts its words short.
      const cut = [...content.querySelectorAll<HTMLElement>(".truncate")]
        .filter((el) => el === content || content.contains(el))
        .reduce((sum, el) => sum + el.scrollWidth - el.clientWidth, 0);
      const width = content.getBoundingClientRect().width;
      // Whole pixels up, as the slot draws it (`w-whole`, L6).
      if (width > 0) rememberWidth(key(), Math.ceil(width + cut - 0.01));
    };
    record();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(record);
    if (box.firstElementChild) observer.observe(box.firstElementChild);
    window.addEventListener("resize", record);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", record);
    };
  });
}

/**
 * Which of the problem count's shapes the bar shows: a phone's (below
 * 768px, the head script's too), the glyph and number (or a quiet "No
 * problems", with its words where the bar has room) where the bar has folded its level
 * 2, or its words (review round 18). As the head script picks it
 * (~/lib/boot-hints), from the same level.
 */
const problemsKey = (): SlotWidth => {
  if (window.innerWidth < 768) return "problems-c";
  return crowdFolds().includes(2) ? "problems-s" : "problems-l";
};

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

/** The problem count, which opens the Problems tab (~/components/workbench/status). */
function ProblemsButton({ compact }: { compact: boolean }) {
  const state = usePlanProblemsState();
  const counts = useProblemCounts();
  const current = useCurrentPlan();
  // An empty schedule has nothing to check, and nothing wrong: its quiet
  // "No problems" check at once (the owner, review round 14: "the problems
  // slot is never blank"; round 13 held its room empty, a hole beside a
  // cut tab at 1024).
  const empty = current?.plan.courses.length === 0;
  // Whether any of the term's schedules has courses, so a count is drawn
  // for one of them: then the slot keeps a count's room (its sizer) for
  // an empty one too, so switching between them never moves the tabs (the
  // owner, review round 13). Where none has, it fits the quiet check, so
  // a first visit's bar has no hole beside it (docs/RULES.md, L6).
  const counted = useTermPlans(current?.termId ?? null).some(
    (plan) => plan.courses.length > 0,
  );
  // Checking until the count is the plan's whole count: never a number
  // that changes as the rest comes in (review round 8).
  const inputsIn = useProblemsInputsIn();
  const checking = !empty && (state.checking || !inputsIn);
  // The term's courses didn't load, so there's nothing to check them
  // against: the canvas says so, with Try again, and the slot keeps its
  // room rather than shimmer as if a count were coming, or give its room
  // up (a failing catalog's retries, review round 12, Screens: the bar's
  // end moved 56px three times).
  const failed = useCatalogFailure() !== null;
  const slot = useRef<HTMLDivElement>(null);
  // Whether the slot has drawn a count or its check this load. Till then
  // it holds the room its first frame drew (the frame snapshot's, or a
  // first visit's), through the checking and a failing catalog alike, so
  // it never goes and comes back (review round 13, Screens: "run fails"
  // drew the room, then dropped it, the bar's end 310 → 375 → 310px).
  // After, the count comes in one frame, and the room keeps the widest
  // it's drawn.
  const drawn = useRef(false);
  const shows = !failed;
  const fill: SlotFill =
    !drawn.current && (failed || checking) ? "loading" : "shown";
  useLayoutEffect(() => {
    const room = slot.current?.firstElementChild;
    if (!room || fill !== "shown") return;
    const width = room.getBoundingClientRect().width;
    if (width <= 0) return;
    drawn.current = true;
  });
  useRememberedWidth(slot, problemsKey, fill);
  return (
    // Its place is the width it last had, from the first paint (the frame
    // snapshot; on a first visit its sizer's), so nothing moves as the
    // count comes (docs/RULES.md, L6). Once the term has a count, it
    // keeps a two-digit count's room (`ProblemsSizer`), the count at its
    // end, and nothing drawn before (round 15: the bar is the window's
    // width and the schedules', not what this load has shown). The glyph's
    // where the bar folds its level 2, the term's plans needing the room
    // (as for the credits), and its words are its name and in its tooltip
    // (ProblemsSlot); "No problems" says its words wherever they fit.
    <ProblemsSlot ref={slot} fill={fill}>
      <div
        data-problems-room=""
        className="grid w-full min-w-0 justify-items-end *:[grid-area:1/1]"
      >
        <ProblemsSizer compact={compact} wordsFrom="fold" always={counted} />
        {shows ? (
          <ProblemsStatus
            held
            quiet={!counted}
            counts={counts}
            checking={checking}
            compact={compact}
            wordsFrom="fold"
            shortcut={tabById("problems").shortcut}
            onOpen={() => openTab("problems", "click")}
          />
        ) : null}
      </div>
    </ProblemsSlot>
  );
}
