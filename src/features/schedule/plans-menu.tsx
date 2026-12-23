import { cn } from "cn";
import {
  ChevronDown,
  Copy,
  Layers,
  Pencil,
  Plus,
  Share2,
  Trash2,
} from "lucide-react";
import {
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { termTagOf } from "~/core/catalog/term-tag";
import { shortTermName, termLabel } from "~/core/catalog/terms";
import { courseCountWords } from "~/core/home/summary";
import { creditsLabel, planCredits } from "~/core/plans/credits";
import type { Plan, TermId } from "~/core/schema";
import { openShare } from "~/features/share/share-button";
import { useIsMobile } from "~/hooks/use-media-query";
import { rememberWidth } from "~/lib/boot-hints";
import {
  useActivePlanId,
  useActiveTerm,
  useHasDrafts,
  useMainPlan,
  useTermCatalog,
  useTermPlans,
  useTermTags,
} from "~/state/hooks";
import { useWorkspace } from "~/state/workspace-store";
import {
  ActionMenu,
  ActionMenuItem,
  ActionMenuRadioGroup,
  ActionMenuRadioItem,
  ActionMenuSeparator,
} from "~/ui/action-menu";
import { BAR_PICKER } from "~/ui/button";
import { isDrawn } from "~/ui/is-drawn";
import { Skeleton } from "~/ui/skeleton";
import { MainPlanMark, TermTag } from "~/ui/term-tag";
import {
  copyPlan,
  createEmptyPlan,
  deletePlan,
  makeMainPlan,
  openGenerate,
  openPlan,
  renamePlan,
} from "./actions";
import { RenameInput, useFocusAfterRename } from "./plan-tabs";
import { TermItems, ViewFourYearItem } from "./term-switcher";

// The phone's term and plan (docs/decisions.md, "One bar at the top"): one
// control in the family bar, "Plan A Spring ’27 Next", opening one sheet (the
// kit's ActionMenu) with the term's plans, New plan and Generate, what to do
// with the open plan, and the terms. A desktop has the term switcher and the
// plan tabs instead (./term-switcher, ./plan-tabs).

export function PlansMenu({ termId }: { termId: TermId }) {
  const { term, terms } = useActiveTerm();
  const tags = useTermTags();
  const allPlans = useWorkspace((s) => s.plans);
  const mainPlans = useWorkspace((s) => s.mainPlans);
  const plans = useTermPlans(termId);
  const activeId = useActivePlanId(termId);
  const active = plans.find((p) => p.id === activeId);
  // No mark with one plan: there's nothing to choose between.
  const mainId = useMainPlan(termId)?.id;
  const marked = useHasDrafts(termId) ? mainId : undefined;
  const catalog = useTermCatalog(termId);
  // The schedule being renamed. Another can open meanwhile (this one deleted
  // on another device): the field goes, never on to name that one.
  const [renamingId, setRenaming] = useState<string | null>(null);
  const renaming = renamingId !== null && renamingId === activeId;
  if (renamingId !== null && !renaming) setRenaming(null);
  // This browser's schedules aren't read yet: no name, as none is known, its
  // place held at the width it last had.
  const hydrated = useWorkspace((s) => s.hydrated);
  const button = useRef<HTMLButtonElement>(null);
  useFolds(button, `${hydrated}\n${active?.name}\n${term?.id}\n${marked}`);
  useRememberedNameWidth(button, hydrated);
  // An item that sends focus somewhere else (the rename field, Generate's
  // course field): the sheet leaves it there as it closes.
  const sentFocus = useRef(false);
  const mobile = useIsMobile();
  const focusAfter = useFocusAfterRename(renaming, () => button.current);

  if (!term || !terms) return <Skeleton className="h-4 w-32" />;
  if (renaming && active)
    return (
      <RenameInput
        plan={active}
        onDone={(name, keyed) => {
          if (name !== null) renamePlan(active.id, name, "menu");
          focusAfter(keyed);
          setRenaming(null);
        }}
      />
    );

  const words = (plan: Plan) => {
    const courses = courseCountWords(plan);
    return catalog && plan.courses.some((c) => c.sectionCode !== null)
      ? `${courses} · ${creditsLabel(planCredits(plan, catalog.index))}`
      : courses;
  };

  return (
    <ActionMenu
      title="Schedules"
      description={term.name}
      tooltip="Switch schedule or term"
      finalFocus={() => {
        const sent = sentFocus.current;
        sentFocus.current = false;
        return sent ? false : null;
      }}
      trigger={
        // The open plan, then its term: "Schedule A  Spring ’27 [Next] ▾".
        <button
          ref={button}
          type="button"
          // Named in full: "Spring 2027, Plan A".
          aria-label={
            hydrated
              ? `${term.name}, ${active?.name ?? "no schedule yet"}`
              : term.name
          }
          // Nothing in it is cut but the name: what doesn't fit gives way
          // whole (`useFolds`). Its container is the bar's plans slot
          // (./top-bar).
          className={cn(
            BAR_PICKER,
            // Clipped across, never down: its 44px touch target reaches past
            // its 28px (styles.css, "Touch targets in the family bar").
            "gap-2 overflow-x-clip whitespace-nowrap text-left",
            // Below 400px, 4px apart inside it, so a phone's name fits
            // beside its term and the problem count.
            "max-[400px]:gap-1 max-[400px]:px-1",
          )}
        >
          {hydrated ? (
            <span
              data-plan-name-part=""
              className="flex shrink-0 items-center gap-1 [[data-fold~='5']_&]:min-w-[min(3rem,34px)] [[data-fold~='5']_&]:shrink max-[400px]:[[data-fold~='5']_&]:mr-1"
            >
              {active && active.id === marked ? (
                <MainPlanMark className="[[data-fold~='3']_&]:hidden" />
              ) : null}
              <span
                data-plan-name=""
                className="emph-label text-sm [[data-fold~='5']_&]:truncate"
              >
                {active?.name ?? "No schedule yet"}
              </span>
            </span>
          ) : (
            <NameHold />
          )}
          {/*
           * The term, at every width, 8px from the name: in full, or short
           * where the room runs out.
           */}
          <span className="flex shrink-0 items-center gap-1">
            <span
              data-term-name=""
              className="emph-meta h-5 whitespace-nowrap leading-5"
            >
              <span className="[[data-fold~='2']_&]:hidden">
                {shortTermName(term.name)}
              </span>
              <span className="hidden [[data-fold~='2']_&]:inline">
                {tinyTermName(term.name)}
              </span>
            </span>
            <span className="flex [[data-fold~='1']_&]:hidden">
              <TermTag tag={termTagOf(term.id, tags)} className="my-px" />
            </span>
          </span>
          {/* At every width: it says the control opens a sheet. */}
          <ChevronDown
            size={14}
            aria-hidden="true"
            className="-ml-1 shrink-0 text-muted max-[400px]:ml-0 max-[400px]:size-3"
          />
        </button>
      }
    >
      {/*
       * Named as "Term" and "Past terms" below are; under a phone's sheet
       * title, which says it, unseen.
       */}
      <ActionMenuRadioGroup
        label="Schedules"
        value={activeId ?? ""}
        onValueChange={(id) => openPlan(termId, id)}
      >
        {plans.map((p) => (
          <ActionMenuRadioItem
            key={p.id}
            value={p.id}
            hint={words(p)}
            icon={
              marked ? (
                <span className="flex size-4 items-center justify-center">
                  {p.id === marked ? <MainPlanMark /> : null}
                </span>
              ) : undefined
            }
          >
            {p.name}
            {p.id === marked ? (
              <span className="sr-only">, your main schedule</span>
            ) : null}
          </ActionMenuRadioItem>
        ))}
      </ActionMenuRadioGroup>
      <ActionMenuSeparator />
      <ActionMenuItem
        icon={<Plus aria-hidden="true" />}
        onSelect={() => createEmptyPlan(termId)}
      >
        New schedule
      </ActionMenuItem>
      <ActionMenuItem
        icon={<Layers aria-hidden="true" />}
        hint="From a list of courses"
        onSelect={() => {
          sentFocus.current = true;
          openGenerate();
        }}
      >
        Generate schedules…
      </ActionMenuItem>
      {active ? (
        <>
          <ActionMenuSeparator />
          {mobile ? (
            // The bar's Share, which a phone's bar has no room for
            // (~/features/share/share-button).
            <ActionMenuItem
              icon={<Share2 aria-hidden="true" />}
              hint="A link, a picture or a calendar file"
              onSelect={openShare}
            >
              Share {active.name}
            </ActionMenuItem>
          ) : null}
          <ActionMenuItem
            icon={<Copy aria-hidden="true" />}
            onSelect={() => copyPlan(active.id)}
          >
            Duplicate {active.name}
          </ActionMenuItem>
          <ActionMenuItem
            icon={<Pencil aria-hidden="true" />}
            onSelect={() => {
              sentFocus.current = true;
              setRenaming(active.id);
            }}
          >
            Rename {active.name}
          </ActionMenuItem>
          {marked !== undefined && active.id !== marked ? (
            <ActionMenuItem
              icon={
                <span className="flex size-4 items-center justify-center">
                  <MainPlanMark />
                </span>
              }
              // Its tooltip in a menu (one 32px item);
              // a phone's sheet shows it as its line.
              tooltip={`Chat, Plan, Todo and your calendar will use it for ${termLabel(active.termId)}.`}
              onSelect={() => makeMainPlan(active.id, "menu")}
            >
              Make main schedule
            </ActionMenuItem>
          ) : null}
          <ActionMenuSeparator />
          <ActionMenuItem
            variant="destructive"
            icon={<Trash2 aria-hidden="true" />}
            confirm={`Delete ${active.name}?`}
            onSelect={() => deletePlan(active.id)}
          >
            Delete {active.name}
          </ActionMenuItem>
        </>
      ) : null}
      <ActionMenuSeparator />
      <TermItems
        label="Term"
        termId={term.id}
        terms={terms}
        tags={tags}
        plans={allPlans}
        mainPlans={mainPlans}
      />
      <ViewFourYearItem termId={term.id} />
    </ActionMenu>
  );
}

/** A term's shortest name: "Sp ’27" for "Spring 2027". */
export function tinyTermName(name: string): string {
  const [season = "", year = ""] = name.split(" ");
  return `${season.slice(0, 2)} \u2019${year.slice(-2)}`;
}

/**
 * The schedule's name's place while this browser's schedules are read: as wide
 * as it last was (the frame snapshot's `plan-name`), or on a first visit as
 * "Schedule A", unseen, with a skeleton over it, so the term after it never
 * moves as the name comes.
 */
function NameHold() {
  return (
    <span
      data-plan-name-hold=""
      aria-hidden="true"
      className="grid shrink-0 items-center"
    >
      <span className="invisible overflow-hidden whitespace-nowrap text-sm [grid-area:1/1] emph-label [:root[data-boot-plan-name]_&]:w-(--boot-w-plan-name)">
        Schedule A
      </span>
      <Skeleton className="h-4 w-full [grid-area:1/1]" />
    </span>
  );
}

/** Keeps the name's width for the next first paint's hold (`NameHold`). */
function useRememberedNameWidth(
  button: RefObject<HTMLButtonElement | null>,
  hydrated: boolean,
) {
  useEffect(() => {
    const part = button.current?.querySelector("[data-plan-name-part]");
    if (!hydrated || !part || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const width = part.getBoundingClientRect().width;
      if (width > 0) rememberWidth("plan-name", Math.ceil(width - 0.01));
    });
    observer.observe(part);
    return () => observer.disconnect();
  });
}

/**
 * What the plans control gives up as its room shrinks, each step with the ones
 * before it: the term's tag (1), a shorter term (2), the main schedule's mark
 * (3), then the name cut short to fit (5). Never the name whole.
 */
export const PLANS_FOLDS = ["", "1", "1 2", "1 2 3", "1 2 3 5"];

/** Puts the first of `PLANS_FOLDS` that fits on the control, before the paint. */
function useFolds(button: RefObject<HTMLButtonElement | null>, key: string) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: decided again when what it says changes
  useLayoutEffect(() => {
    const el = button.current;
    const room = el?.parentElement;
    if (!el || !room) return;
    const foldToRoom = () => {
      if (!isDrawn(el, {})) return;
      for (const fold of PLANS_FOLDS) {
        el.setAttribute("data-fold", fold);
        if (el.scrollWidth - room.clientWidth <= 0.5) return;
      }
    };
    foldToRoom();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(foldToRoom);
    observer.observe(room);
    document.fonts?.addEventListener("loadingdone", foldToRoom);
    return () => {
      observer.disconnect();
      document.fonts?.removeEventListener("loadingdone", foldToRoom);
    };
  }, [key]);
}
