import { cn } from "cn";
import { ChevronDown, Copy, Layers, Pencil, Plus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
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
        // The open plan over its term, "Plan A ▾ / Spring ’27 [Next]".
        <button
          type="button"
          // Named in full: "Spring 2027, Plan A".
          aria-label={`${term.name}, ${active?.name ?? "no schedule yet"}`}
          // One control, always inside the bar's 3rem (review round 3: at
          // 320px it wrapped to three lines, 74px tall). Both the plan and
          // its term show at every width (review round 4: at 768px it read
          // only "Plan A", and at 320px "Pl…"): stacked, as a bar's title
          // and its line (`BarTitle`), so it needs only the wider of the
          // two. With little room the term's tag goes first (it's in the
          // sheet), and a long plan name truncates last. Its container is
          // the bar's plans slot (./top-bar).
          className={cn(
            "flex h-9 min-w-0 items-center gap-1 whitespace-nowrap px-2 text-left transition-colors hover:bg-hover data-popup-open:bg-hover",
            // A phone's bar gives a schedule's name every pixel it can:
            // "Copy of Schedule A" whole at 375px.
            "max-[400px]:gap-0.5 max-[400px]:px-1",
            RADIUS.control,
          )}
        >
          <span className="flex min-w-0 flex-col">
            {/* The plan you're in is the Label; its term, the plan's
                parent, the line under it (docs/DESIGN.md §7.8). */}
            <span className="flex min-w-0 items-center gap-1">
              {active && active.id === marked ? <MainPlanMark /> : null}
              <span
                data-plan-name=""
                className="emph-label min-w-0 truncate text-sm leading-tight"
              >
                {active?.name ?? "No schedule yet"}
              </span>
            </span>
            <span className="flex min-w-0 items-center gap-1">
              <span data-term-name="" className="emph-meta min-w-0 truncate">
                {shortTermName(term.name)}
              </span>
              <TermTag
                tag={termTagOf(term.id, tags)}
                className="h-4 @max-[15rem]:hidden"
              />
            </span>
          </span>
          {/* Not on the narrowest phones: there the schedule's whole name
              takes its room ("Schedule A" at 320px; review round 4's rule:
              the name and its term in full, never cut). The control still
              opens the sheet, and says so to a screen reader. */}
          <ChevronDown
            size={14}
            aria-hidden="true"
            className="shrink-0 text-muted max-[359px]:hidden"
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
              hint={`Chat, Plan, Todo and your calendar will use it for ${termLabel(active.termId)}.`}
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
