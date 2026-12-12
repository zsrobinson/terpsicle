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
  const nameLine = useRef<HTMLSpanElement>(null);
  const tagLine = useRef<HTMLSpanElement>(null);
  useDropped(nameLine, tagLine);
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
          // beside 28px controls). What doesn't fit gives way by wrapping
          // out of the control's one line: the term's tag first, then the
          // name's last words, a whole word at a time, with an ellipsis;
          // the term and the chevron always stay (the owner, review round
          // 14: the term at every width, nothing cut inside a word; round
          // 10: at 768px its chevron drawn past the control over the save
          // dot). Its container is the bar's plans slot (./top-bar). As
          // wide as its words, on whole pixels (L6).
          className={cn(
            "flex h-7 w-whole min-w-0 max-w-full items-center gap-1 whitespace-nowrap px-2 text-left outline-hidden transition-colors hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/30 data-popup-open:bg-hover",
            // A phone's bar gives a schedule's name every pixel it can:
            // "Copy of Schedule A" whole at 375px.
            "max-[400px]:gap-0.5 max-[400px]:px-1",
            RADIUS.control,
          )}
        >
          {active && active.id === marked ? <MainPlanMark /> : null}
          {/* The name, a word at a time: one line, as tall as the control,
              where a word that doesn't fit wraps below it, out of sight
              (`useDropped`), and an ellipsis after the words that stay
              says there's more. Never cut inside a word (the owner, review
              round 14). It gives way only once the term's tag has gone:
              the tag's line shrinks a million times faster. */}
          <span
            ref={nameLine}
            data-plan-name=""
            className="emph-label flex h-5 min-w-0 flex-wrap items-center overflow-hidden text-sm leading-5 data-squeeze:block data-squeeze:truncate [&>[data-dropped]]:hidden"
          >
            {/* First on the line, so even the first word can wrap away
                whole rather than be cut. */}
            <span className="h-5 w-0" />
            {nameWords(active?.name ?? "No schedule yet").map((word, i) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: the words of one name, in order
                key={i}
                className="h-5 whitespace-pre [[data-squeeze]>&]:inline"
              >
                {word}
              </span>
            ))}
          </span>
          <span
            aria-hidden="true"
            data-name-more=""
            // Right after the last word, the control's gap taken back.
            className="emph-label -ml-1 hidden shrink-0 text-sm max-[400px]:-ml-0.5 [[data-cut]+&]:inline"
          >
            …
          </span>
          {/* The term, at every width (the owner, review round 14: it was
              missing at 768, 390 and 320px); the name gives way first. */}
          <span
            data-term-name=""
            className="emph-meta h-5 shrink-0 whitespace-nowrap leading-5"
          >
            {shortTermName(term.name)}
          </span>
          {/* Its tag on a line of its own, the first to give way: a tag
              that doesn't fit wraps below, out of sight. */}
          <span
            ref={tagLine}
            className="flex h-5 min-w-0 shrink-[1000000] flex-wrap items-center overflow-hidden data-cut:hidden [&>[data-dropped]]:hidden"
          >
            <span className="h-5 w-0" />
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
 * A name's words, each with the space before it, so the words that stay
 * read as typed: "Engineering", " heavy", " option".
 */
export function nameWords(name: string): string[] {
  return name
    .trim()
    .split(/(?=\s+\S)/)
    .filter((word) => word.trim() !== "");
}

/**
 * Marks what the plans control's lines can't fit (the term's tag, then
 * the name's last words, wrapped out of sight for want of room) as
 * dropped, and the name's line as cut where it dropped a word, for the
 * ellipsis after it. Decided anew whenever the room changes, all before
 * the paint (a layout effect, and a ResizeObserver's callback, which runs
 * before it too), so nothing shows and then goes: what drops is what
 * doesn't fit now, and a word comes back as soon as it does. The bar's
 * room no longer changes after its first paint (the problem count's slot
 * keeps its room, failing catalog and all: ./top-bar), so neither does
 * what's dropped (CI's Screens, review round 11: "Next" in and out three
 * times as the slot gave its room up and took it back).
 */
function useDropped(
  nameLine: RefObject<HTMLElement | null>,
  tagLine: RefObject<HTMLElement | null>,
) {
  useLayoutEffect(() => {
    const name = nameLine.current;
    const tag = tagLine.current;
    if (!name || !tag) return;
    /**
     * Marks the parts of `line` from the first below its first line on:
     * what follows a dropped part drops with it, so a short word after a
     * long one never rises into its place. Whether any did.
     */
    const drop = (line: HTMLElement) => {
      const top = line.getBoundingClientRect().top;
      let dropping = false;
      for (const part of line.children) {
        dropping ||=
          part.hasAttribute("data-dropped") ||
          part.getBoundingClientRect().top > top + 1;
        if (dropping) part.setAttribute("data-dropped", "");
      }
      return dropping;
    };
    const mark = () => {
      for (const line of [name, tag]) {
        line.removeAttribute("data-cut");
        line.removeAttribute("data-squeeze");
        for (const part of line.querySelectorAll(":scope > [data-dropped]"))
          part.removeAttribute("data-dropped");
      }
      // The tag first: while it's on the line, the name keeps its room.
      // Gone, its line goes too, and the gap before it.
      if (drop(tag)) tag.setAttribute("data-cut", "");
      if (!drop(name)) return;
      // The ellipsis takes its room: what no longer fits beside it drops
      // too.
      name.setAttribute("data-cut", "");
      drop(name);
      // Not even its first word fits beside the ellipsis: the name cut
      // where the room ends, with an ellipsis, rather than no name at all
      // (only a phone's narrowest bars, ~320px, with a long first word).
      if (name.children[1]?.hasAttribute("data-dropped")) {
        name.removeAttribute("data-cut");
        name.setAttribute("data-squeeze", "");
        for (const part of name.querySelectorAll(":scope > [data-dropped]"))
          part.removeAttribute("data-dropped");
      }
    };
    mark();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(mark);
    // The room the control has: the bar's plans slot, which the control
    // fits within. The control itself is only as wide as what it shows.
    const room = name.closest("button")?.parentElement;
    if (room) observer.observe(room);
    for (const line of [name, tag]) {
      observer.observe(line);
      for (const part of line.children) observer.observe(part);
    }
    const parts = new MutationObserver(() => {
      for (const line of [name, tag])
        for (const part of line.children) observer.observe(part);
      mark();
    });
    for (const line of [name, tag]) parts.observe(line, { childList: true });
    window.addEventListener("resize", mark);
    return () => {
      observer.disconnect();
      parts.disconnect();
      window.removeEventListener("resize", mark);
    };
  });
}
