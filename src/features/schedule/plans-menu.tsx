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
// control in the family bar, "Plan A" over "Spring ’27 Next", opening one sheet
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
  const line = useRef<HTMLSpanElement>(null);
  useDroppedStays(line);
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
          type="button"
          // Named in full: "Spring 2027, Plan A".
          aria-label={`${term.name}, ${active?.name ?? "no schedule yet"}`}
          // One control of the bar's one height, 28px, on one line
          // (docs/RULES.md, L6; review round 9: two lines made it 36px
          // beside 28px controls). What comes after the schedule's name
          // gives way first, by wrapping out of the control's one line:
          // the term's tag, then the term (both are in the sheet, and in
          // the control's name); then the name, with an ellipsis, and the
          // chevron always stays (review round 10: a 24-letter name cut
          // hard at 320px, and at 768px its chevron drawn past the control
          // over the save dot). Its container is the bar's plans slot
          // (./top-bar). As wide as its words, on whole pixels (L6).
          className={cn(
            "flex h-7 w-whole min-w-0 max-w-full items-center gap-1 whitespace-nowrap px-2 text-left outline-hidden transition-colors hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/30 data-popup-open:bg-hover",
            // A phone's bar gives a schedule's name every pixel it can:
            // "Copy of Schedule A" whole at 375px.
            "max-[400px]:gap-0.5 max-[400px]:px-1",
            RADIUS.control,
          )}
        >
          {active && active.id === marked ? <MainPlanMark /> : null}
          <span
            data-plan-name=""
            // Gives way only once what's after it has gone: the term's
            // line shrinks a million times faster. A factor under 1 here
            // gave way by only that fraction of what it had to (CSS's
            // flex rule), so the name ran out of the control instead.
            className="emph-label min-w-0 truncate text-sm"
          >
            {active?.name ?? "No schedule yet"}
          </span>
          {/* One line, as tall as the control, giving way before the
              name: a part that doesn't fit wraps below it, out of sight,
              and stays out of sight at this width (`useDroppedStays`). */}
          <span
            ref={line}
            className="flex h-5 min-w-0 shrink-[1000000] flex-wrap items-center gap-x-1 overflow-hidden [&>[data-dropped]]:hidden"
          >
            {/* First on the line, so the term after it can wrap away
                whole rather than be cut. */}
            <span className="h-5 w-0" />
            <span
              data-term-name=""
              className="emph-meta h-5 leading-5 whitespace-nowrap"
            >
              {shortTermName(term.name)}
            </span>
            <TermTag tag={termTagOf(term.id, tags)} className="my-px" />
          </span>
          {/* At every width: it says the control opens a sheet. */}
          <ChevronDown
            size={14}
            aria-hidden="true"
            className="shrink-0 text-muted"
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

/**
 * Keeps what the plans control's line dropped (the term's tag, then the
 * term, wrapped out of sight for want of room) dropped at this window
 * width, so it never comes back as the bar's room changes after the first
 * paint: the problem count's slot giving its room up as a failed catalog
 * is tried again, then taking it back, put "Next" in and out of the bar
 * three times, moving the chevron with it (CI's Screens, review round 11;
 * docs/RULES.md, L6). A wider window decides again. Measured before the
 * paint (a layout effect, and a ResizeObserver's callback, which runs
 * before it too), and marked on the element, as the room changes with no
 * render of this one.
 */
function useDroppedStays(line: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = line.current;
    if (!el) return;
    let width = window.innerWidth;
    const mark = () => {
      if (window.innerWidth !== width) {
        width = window.innerWidth;
        for (const part of el.querySelectorAll(":scope > [data-dropped]"))
          part.removeAttribute("data-dropped");
      }
      // What follows a dropped part drops with it: the term's tag never
      // shows without the term it tags (review round 13: at 768px the
      // term wrapped away and "Next" took its place, naming nothing).
      const top = el.getBoundingClientRect().top;
      let dropping = false;
      for (const part of el.children) {
        dropping ||=
          part.hasAttribute("data-dropped") ||
          part.getBoundingClientRect().top > top + 1;
        if (dropping) part.setAttribute("data-dropped", "");
      }
    };
    mark();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(mark);
    observer.observe(el);
    for (const part of el.children) observer.observe(part);
    const parts = new MutationObserver(() => {
      for (const part of el.children) observer.observe(part);
      mark();
    });
    parts.observe(el, { childList: true });
    window.addEventListener("resize", mark);
    return () => {
      observer.disconnect();
      parts.disconnect();
      window.removeEventListener("resize", mark);
    };
  }, [line]);
}
