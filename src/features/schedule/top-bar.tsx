import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import {
  type CSSProperties,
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
import { rememberWidth, type SlotWidth } from "~/lib/boot-hints";
import { useCatalog } from "~/state/catalog-store";
import { useCampus } from "~/state/data-hooks";
import {
  useActiveTerm,
  useCreditsLabel,
  useCurrentPlan,
  usePlanProblemsState,
  useProblemCounts,
  useTermCatalog,
  useTermPlans,
} from "~/state/hooks";
import { changesQuery, seatsQuery } from "~/state/query/catalog";
import { usePublishedSource } from "~/state/query/published";
import { useShare } from "~/state/share-store";
import { useUi } from "~/state/ui-store";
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
  // Below 1680px the named product tabs, term, plan tabs, the problem count
  // and Share fill the bar (e2e/header-tabs.spec.ts), and the Courses
  // panel's header already says "N courses · N credits"
  // (QA2; docs/decisions.md, "Crowded bars give their context the room").
  // From there, a slot that paints at the width the snapshot kept, or, on
  // a first visit, the "0 credits" a new plan shows, held while the plan
  // loads.
  const label = useCreditsLabel();
  const slot = useRef<HTMLDivElement>(null);
  const fill: SlotFill = label === null ? "loading" : "shown";
  useRememberedWidth(slot, () => "credits", fill);
  return (
    <CreditsSlot
      ref={slot}
      fill={fill}
      className="max-[1680px]:hidden [:root[data-bar-crowd]_&]:hidden"
    >
      {label === null ? (
        <CreditsPlaceholder />
      ) : (
        <CreditsStatus label={label} />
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
 * Which of the problem count's shapes the window shows: a phone's (below
 * 768px, the head script's too), the glyph and number, or words from
 * 1536px.
 */
const problemsKey = (): SlotWidth =>
  window.innerWidth < 768
    ? "problems-c"
    : window.innerWidth >= 1536
      ? "problems-l"
      : "problems-s";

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

/**
 * The widest the problem count has been drawn this load, in each of its
 * shapes (`problemsKey`): its slot keeps at least that, so switching to a
 * schedule with a shorter count, none, or no courses moves nothing beside
 * it (the owner, review round 13).
 */
const widestProblems: Partial<Record<SlotWidth, number>> = {};

/** The problem count, which opens the Problems tab (~/components/workbench/status). */
function ProblemsButton({ compact }: { compact: boolean }) {
  const state = usePlanProblemsState();
  // Checking until the count is the plan's whole count: never a number
  // that changes as the rest comes in (review round 8).
  const inputsIn = useProblemsInputsIn();
  const checking = state.checking || !inputsIn;
  const counts = useProblemCounts();
  const current = useCurrentPlan();
  // An empty plan has nothing to check: "No problems" on a first visit is
  // noise beside the two ways to start. The rail's Problems tab stays.
  const empty = current?.plan.courses.length === 0;
  // Whether any of the term's schedules has courses, so a count is drawn
  // for one of them: then an empty one keeps the slot's room, empty, so
  // switching between them never moves the tabs (the owner, review round
  // 13: the count vanished for "Engineering heavy option" and the tabs
  // grew 150/150 → 172/193px at 1024).
  const counted = useTermPlans(current?.termId ?? null).some(
    (plan) => plan.courses.length > 0,
  );
  // The term's courses didn't load, so there's nothing to check them
  // against: the canvas says so, with Try again, and the slot stays empty
  // rather than shimmer as if a count were coming.
  const failed = useCatalogFailure() !== null;
  const slot = useRef<HTMLDivElement>(null);
  // Whether the slot has been drawn this load: then it keeps its room,
  // whatever comes (a failing catalog's retries, review round 12, Screens:
  // the bar's end moved 56px three times; a schedule still being checked).
  const drawn = useRef(false);
  const shows = !empty && !failed;
  const kept = shows || (empty && counted) || (failed && drawn.current);
  const fill: SlotFill = !kept
    ? "none"
    : shows && checking && !drawn.current
      ? "loading"
      : "shown";
  useLayoutEffect(() => {
    const room = slot.current?.firstElementChild;
    if (!room) return;
    const width = room.getBoundingClientRect().width;
    if (width <= 0) return;
    // Drawn while it checks too: a catalog that then fails keeps the room
    // it had (Screens, review round 13: "run fails" drew the room, then
    // dropped it, the bar's end 310 → 375 → 310px).
    drawn.current = true;
    if (fill !== "shown") return;
    const key = problemsKey();
    widestProblems[key] = Math.max(widestProblems[key] ?? 0, Math.ceil(width));
  });
  useRememberedWidth(slot, problemsKey, fill);
  const least = {
    "--problems-least-c": px(widestProblems["problems-c"]),
    "--problems-least-s": px(widestProblems["problems-s"]),
    "--problems-least-l": px(widestProblems["problems-l"]),
  } as CSSProperties;
  return (
    // Its place is the width it last had, from the first paint (the frame
    // snapshot; on a first visit none, its plan new and empty), so
    // nothing moves as the count comes, and no room where no schedule of
    // the term has anything to count (docs/RULES.md, L6). It keeps at
    // least a two-digit count's room (`ProblemsSizer`) and the widest it's
    // been this load, the count at its end, so the room it leaves is the
    // strip's free room. The glyph's below 1536px, where the term's plans
    // need the room (as for the credits), and its words are its name and
    // in its tooltip (ProblemsSlot).
    <ProblemsSlot ref={slot} fill={fill}>
      {/* Nothing in it where it keeps no room, so the snapshot keeps 0. */}
      {kept ? (
        <div
          data-problems-room=""
          style={least}
          className="grid w-full min-w-0 justify-items-end *:[grid-area:1/1] max-md:min-w-(--problems-least-c) md:max-2xl:min-w-(--problems-least-s) 2xl:min-w-(--problems-least-l)"
        >
          <ProblemsSizer compact={compact} wordsFrom="2xl" always />
          {shows ? (
            <ProblemsStatus
              held
              counts={counts}
              checking={checking}
              compact={compact}
              wordsFrom="2xl"
              shortcut={tabById("problems").shortcut}
              onOpen={() => openTab("problems", "click")}
            />
          ) : null}
        </div>
      ) : null}
    </ProblemsSlot>
  );
}

/** A width for a custom property, or none. */
const px = (n: number | undefined) => (n === undefined ? undefined : `${n}px`);
