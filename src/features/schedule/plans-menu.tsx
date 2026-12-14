import { cn } from "cn";
import { ChevronDown, Copy, Layers, Pencil, Plus, Trash2 } from "lucide-react";
import { type RefObject, useLayoutEffect, useRef, useState } from "react";
import { termTagOf } from "~/core/catalog/term-tag";
import { shortTermName, termLabel } from "~/core/catalog/terms";
import { creditsLabel, planCredits } from "~/core/plans/credits";
import type { Plan, TermId } from "~/core/schema";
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
import { RADIUS } from "~/ui/radius";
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
import { RenameInput } from "./plan-tabs";
import { TermItems, ViewFourYearItem } from "./term-switcher";

// The phone's term and plan (docs/decisions.md, "One bar at the top"): one
// control in the family bar, "Plan A  Spring ’27 Next", opening one sheet
// (the kit's ActionMenu) with the term's plans, New plan and Generate,
// what to do with the open plan (Rename, Duplicate, Make main plan,
// Delete), and the terms. A desktop keeps the term switcher and the plan
// tabs (./term-switcher, ./plan-tabs), which have the room.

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
  const [renaming, setRenaming] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  useFolds(button, `${active?.name}\n${term?.id}\n${marked}`);
  // An item that sends focus somewhere else (the rename field, Generate's
  // course field): the sheet leaves it there as it closes.
  const sentFocus = useRef(false);

  if (!term || !terms) return <Skeleton className="h-4 w-32" />;
  if (renaming && active)
    return (
      <RenameInput
        plan={active}
        onDone={(name) => {
          if (name !== null) renamePlan(active.id, name, "menu");
          setRenaming(false);
        }}
      />
    );

  const words = (plan: Plan) => {
    const count = plan.courses.length;
    const courses =
      count === 0
        ? "No courses yet"
        : `${count} ${count === 1 ? "course" : "courses"}`;
    return catalog && count > 0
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
          aria-label={`${term.name}, ${active?.name ?? "no schedule yet"}`}
          // One control of the bar's one height, 28px, on one line
          // (docs/RULES.md, L6; review round 9: two lines made it 36px
          // beside 28px controls). Nothing in it is ever cut: what doesn't
          // fit gives way whole, in turn (`useFolds`): the term's tag, then
          // the term's long form for its short one ("Sp ’27"), then "Sign
          // in"'s word, then the schedule's name; the term and the chevron
          // always stay (the owner, review round 15: "no word cut
          // mid-letter, at least 8px between bar parts, shorten the term
          // first, then drop the name"). Its container is the bar's plans
          // slot (./top-bar). As wide as its words, on whole pixels (L6).
          className={cn(
            "flex h-7 w-whole min-w-0 max-w-full items-center gap-2 overflow-hidden whitespace-nowrap px-2 text-left outline-hidden transition-colors hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/30 data-popup-open:bg-hover",
            "max-[400px]:px-1",
            RADIUS.control,
          )}
        >
          <span
            data-plan-name-part=""
            className="flex shrink-0 items-center gap-1 [[data-fold~='4']_&]:hidden"
          >
            {active && active.id === marked ? <MainPlanMark /> : null}
            <span data-plan-name="" className="emph-label text-sm">
              {active?.name ?? "No schedule yet"}
            </span>
          </span>
          {/* The term, at every width (the owner, review round 14), 8px
              from the name: in full, or short where the room runs out. */}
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
            className="-ml-1 shrink-0 text-muted"
          />
        </button>
      }
    >
      <ActionMenuRadioGroup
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
              setRenaming(true);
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
              // Its tooltip in a menu (one 32px item, docs/RULES.md K5);
              // a phone's sheet shows it as its line.
              tooltip={`Chat, Plan, Todo and your calendar will use it for ${termLabel(active.termId)}.`}
              onSelect={() => makeMainPlan(active.id, "menu")}
            >
              Make main schedule
            </ActionMenuItem>
          ) : null}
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
 * The plans control's folds, tried in turn (`useFolds`): none, then the
 * tag, the short term, "Sign in"'s icon, and the name; with the name gone,
 * the term in full again where it fits.
 */
const FOLDS = ["", "1", "1 2", "1 2 3", "1 3 4", "1 2 3 4"];

/**
 * The least the plans control folds to fit its room, decided whenever the
 * room or what it says changes, before the paint: 1 hides the term's tag,
 * 2 shortens the term, 3 makes "Sign in" its icon (on the bar, where the
 * account's signed-out entry reads it), 4 drops the schedule's name
 * (`FOLDS`). Each is tried in turn on the control as it is, so what shows
 * is a function of the room and the words alone.
 */
function useFolds(button: RefObject<HTMLButtonElement | null>, key: string) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: decided again when what it says changes
  useLayoutEffect(() => {
    const el = button.current;
    const room = el?.parentElement;
    const bar = el?.closest<HTMLElement>("[data-slot=app-bar]");
    if (!el || !room) return;
    const set = (fold: string) => {
      if (fold === "") el.removeAttribute("data-fold");
      else el.setAttribute("data-fold", fold);
      bar?.toggleAttribute("data-signin-folded", fold.includes("3"));
    };
    const foldToRoom = () => {
      for (const fold of FOLDS) {
        set(fold);
        if (el.scrollWidth <= el.clientWidth + 0.5) return;
      }
    };
    foldToRoom();
    if (typeof ResizeObserver === "undefined") return;
    let last = room.clientWidth;
    const observer = new ResizeObserver(() => {
      if (Math.abs(room.clientWidth - last) < 0.5) return;
      last = room.clientWidth;
      foldToRoom();
    });
    observer.observe(room);
    window.addEventListener("resize", foldToRoom);
    document.fonts?.addEventListener("loadingdone", foldToRoom);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", foldToRoom);
      document.fonts?.removeEventListener("loadingdone", foldToRoom);
      bar?.removeAttribute("data-signin-folded");
    };
  }, [key]);
}
