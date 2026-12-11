import { cn } from "cn";
import {
  ChevronDown,
  Copy,
  Ellipsis,
  Layers,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { termLabel } from "~/core/catalog/terms";
import type { Plan, TermId } from "~/core/schema";
import { rememberWidth } from "~/lib/boot-hints";
import {
  useActivePlanId,
  useHasDrafts,
  useMainPlan,
  useTermPlans,
} from "~/state/hooks";
import { useUi } from "~/state/ui-store";
import { useWorkspace } from "~/state/workspace-store";
import { ActionMenu, ActionMenuItem } from "~/ui/action-menu";
import { buttonVariants } from "~/ui/button";
import { FIELD_CLASS } from "~/ui/input";
import { RADIUS } from "~/ui/radius";
import { MainPlanMark } from "~/ui/term-tag";
import { WithTooltip } from "~/ui/tooltip";
import {
  copyPlan,
  createEmptyPlan,
  deletePlan,
  makeMainPlan,
  openGenerate,
  openPlan,
  renamePlan,
} from "./actions";
import { nameLacks, useBarRoom } from "./bar-room";
import { PlanTabsPlaceholder } from "./term-slot";

// Plan tabs in the top bar (SPEC §2, §3.1): the open tab has a … menu
// (Rename, Duplicate, Make main plan, Delete), double-click renames in
// place, tabs past the room the bar has go into a "N more" menu, and `+`
// offers Empty / Copy / Generate. With two or more plans, the main plan's
// tab carries a small red square (V2 §5.5); the others are drafts.
//
// Opening a tab never resizes it (docs/RULES.md, R-A and R-C), as a
// browser's tab strip: every tab keeps the room its name takes in medium
// (the open tab's weight, C3) and the room of its …, which shows on the
// open tab and on a tab under the pointer or with focus, as a browser tab's
// close button. So a click changes no width, nothing has to be held under
// the pointer, and no name is cut beside a gap (review round 12: the held
// strip drew "Sched… ⋯" with 26px of nothing in the tab before it).

/** Which plans get a tab. The open plan always does, in its own place. */
export function splitTabs(
  plans: readonly Plan[],
  activeId: string | undefined,
  maxVisible: number,
): { visible: readonly Plan[]; overflow: readonly Plan[] } {
  if (plans.length <= maxVisible) return { visible: plans, overflow: [] };
  const room = Math.max(1, maxVisible);
  let visible = plans.slice(0, room);
  const active = plans.find((p) => p.id === activeId);
  if (active && !visible.includes(active))
    visible = [...visible.slice(0, room - 1), active];
  return { visible, overflow: plans.filter((p) => !visible.includes(p)) };
}

/**
 * The least a tab gives way to before the strip sends one more schedule to
 * "N more": the open tab's …, and a few letters of its name.
 */
const TAB_FLOOR_PX = 80;

/**
 * The most each tab may take so `widths` fill `room`, the widest giving way
 * first (as a browser's tabs do): null when every one fits whole.
 */
export function tabCap(widths: readonly number[], room: number): number | null {
  const total = widths.reduce((sum, w) => sum + w, 0);
  if (total <= room) return null;
  const sorted = [...widths].sort((a, b) => a - b);
  let left = room;
  for (let i = 0; i < sorted.length; i++) {
    const share = left / (sorted.length - i);
    const w = sorted[i] ?? 0;
    if (w > share) return share;
    left -= w;
  }
  return null;
}

/**
 * How many tabs the bar has room for, from 1 to `max`, and how wide each
 * may be (`cap`). Short of room, the longest names give way first, down to
 * `TAB_FLOOR_PX`; past that the rest go into the "N more" menu, which says
 * how many, instead of running under the bar's status (QA2: "Plan A" over
 * "4 credits" at 1100px). Measured before paint; any change of room or
 * schedules starts over from `max`.
 */
function useTabsThatFit(max: number, names: string, paused: boolean) {
  const ref = useRef<HTMLElement>(null);
  const [fit, setFit] = useState(max);
  const [cap, setCap] = useState<number | null>(null);
  const [room, setRoom] = useState(0);
  useLayoutEffect(() => {
    const parent = ref.current?.parentElement;
    if (!parent || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setRoom(parent.clientWidth));
    observer.observe(parent);
    return () => observer.disconnect();
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: start over when the room, the plans or their names change
  useLayoutEffect(() => setFit(max), [max, names, room, paused]);
  useLayoutEffect(() => {
    const nav = ref.current;
    const parent = nav?.parentElement;
    // Not while a tab is being renamed (its field is wider than the tab),
    // nor while the strip is held under the pointer (R-A).
    if (!nav || !parent || paused) return;
    const tabs = [...nav.querySelectorAll<HTMLElement>("li[data-plan-id]")];
    let shown = 0;
    // Each tab's whole width: what it takes now, plus what its name lacks.
    const whole = tabs.map((li) => {
      const width = li.getBoundingClientRect().width;
      shown += width;
      return width + nameLacks(li);
    });
    // The rest of the strip (gaps, "N more", +) keeps its size.
    const rest = nav.scrollWidth - shown;
    const next = tabCap(whole, parent.clientWidth - rest);
    if (next !== null && next < TAB_FLOOR_PX && fit > 1) {
      // Only if nothing started over in this same commit.
      setFit((now) => (now === fit ? fit - 1 : now));
      return;
    }
    setCap((now) =>
      now === next ||
      (now !== null && next !== null && Math.abs(now - next) < 0.5)
        ? now
        : next,
    );
  });
  return { ref, fit, cap };
}

export function PlanTabs({
  termId,
  maxVisible = 5,
}: {
  termId: TermId;
  maxVisible?: number;
}) {
  const plans = useTermPlans(termId);
  const activeId = useActivePlanId(termId);
  // No mark with one plan: there's nothing to choose between.
  const mainId = useMainPlan(termId)?.id;
  const marked = useHasDrafts(termId) ? mainId : undefined;
  const mainNote = useId();
  const [editing, setEditing] = useState<{
    id: string;
    via: "menu" | "double-click";
  } | null>(null);
  // This browser's schedules are still being read: no tab yet, and no +
  // where the first tab will be (review round 8: the + painted there and
  // jumped 116px right as the tab came), and nothing measured, so the bar
  // keeps the level its first frame drew (./bar-room).
  const hydrated = useWorkspace((s) => s.hydrated);
  const held = editing !== null || !hydrated;
  const room = useTabsThatFit(
    maxVisible,
    plans.map((p) => p.name).join("\n"),
    held,
  );
  // The tabs' width, for their placeholder's on the next first paint.
  const tabsWidth = useRememberedTabsWidth(held);
  // What grows in the bar gives way before a tab does (./bar-room).
  useBarRoom(
    room.ref,
    plans.map((p) => p.name),
    held,
  );
  const { visible, overflow } = splitTabs(plans, activeId, room.fit);
  const active = plans.find((p) => p.id === activeId);
  // Room for one tab alone: its name gives way, not the "N more" or the +.
  const alone = room.fit <= 1;

  return (
    // A list of buttons, not an ARIA tablist: the open plan's … menu button
    // sits beside its tab, and a tablist may hold nothing but tabs. The open
    // plan is `aria-current`. Its hover is the bar's start's one gliding
    // fill (~/components/app-bar), which slides here from the term.
    <nav
      ref={room.ref}
      aria-label="Schedules"
      className="flex min-w-0 items-center gap-1"
    >
      {hydrated ? (
        <>
          {/* Never narrower than its tabs' whole names, so the bar knows when
          one more goes into the menu; with one tab, it gives way. */}
          <ul
            ref={tabsWidth}
            className={cn("flex items-center gap-1", alone && "min-w-0")}
          >
            {visible.map((plan) =>
              editing?.id === plan.id ? (
                <li key={plan.id} className="flex">
                  <RenameInput
                    plan={plan}
                    onDone={(name) => {
                      if (name !== null) renamePlan(plan.id, name, editing.via);
                      // A new name lays the strip out again, and the bar
                      // weighs its room anew (./bar-room).
                      setEditing(null);
                    }}
                  />
                </li>
              ) : (
                <PlanTab
                  key={plan.id}
                  plan={plan}
                  active={plan.id === activeId}
                  main={plan.id === marked}
                  mainNote={mainNote}
                  drafts={marked !== undefined}
                  alone={alone}
                  cap={room.cap}
                  onOpen={() => openPlan(termId, plan.id)}
                  onRename={(via) => setEditing({ id: plan.id, via })}
                />
              ),
            )}
          </ul>
          {overflow.length > 0 ? (
            <OverflowMenu
              plans={overflow}
              mainId={marked}
              onOpen={(id) => openPlan(termId, id)}
            />
          ) : null}
          <NewPlanMenu termId={termId} current={active} />
          {/* What the main plan's tab is, for its aria-describedby. */}
          <span id={mainNote} hidden>
            Your main schedule
          </span>
        </>
      ) : (
        <PlanTabsPlaceholder />
      )}
    </nav>
  );
}

/**
 * Keeps the tabs' width in the frame snapshot (~/lib/boot-hints,
 * `plans`), for the placeholder the next first paint draws in their place
 * (./term-slot): not while they're held or being renamed.
 */
function useRememberedTabsWidth(held: boolean) {
  const ref = useRef<HTMLUListElement | null>(null);
  useEffect(() => {
    const list = ref.current;
    if (!list || held || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const width = list.getBoundingClientRect().width;
      if (width > 0) rememberWidth("plans", width);
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, [held]);
  return ref;
}

function PlanTab({
  plan,
  active,
  main,
  mainNote,
  drafts,
  alone,
  cap,
  onOpen,
  onRename,
}: {
  plan: Plan;
  active: boolean;
  /** The id of the words that say it's the main plan. */
  mainNote: string;
  /** The term's main plan, with two or more plans (so it's marked). */
  main: boolean;
  /** The term has two or more plans: a draft's menu offers Make main plan. */
  drafts: boolean;
  /** The bar's one tab: its name truncates where the room runs out. */
  alone: boolean;
  /** The most it may take, where the strip is short of room. */
  cap: number | null;
  onOpen: () => void;
  onRename: (via: "menu" | "double-click") => void;
}) {
  const renaming = useRef(false);
  const term = termLabel(plan.termId);
  return (
    <li
      data-glide-item=""
      data-plan-id={plan.id}
      style={{
        // On a whole pixel, so the tabs after it are too (L6).
        maxWidth: cap !== null ? Math.floor(cap) : undefined,
      }}
      // The open tab, raised: the bar's fill slides on under it rather than
      // fading out beside it (docs/RULES.md, M1), hidden by its paper.
      data-state={active ? "current" : undefined}
      className={cn(
        // Rhea's toggle at the bar's one height, a 28px pill (docs/RULES.md,
        // R1 and L6). The … sits over its end.
        // As wide as its name, on whole pixels (L6).
        "group/tab relative flex h-7 w-whole items-center transition-colors",
        alone ? "min-w-0 shrink" : "shrink-0",
        RADIUS.control,
        // The open plan: Rhea's active trigger, raised onto paper with a
        // small shadow (in dark, the field's edge), its name medium; the
        // others plain, with the weak gliding hover (docs/RULES.md, C4).
        active &&
          "bg-raised shadow-sm ring-1 ring-fg/5 dark:bg-input/30 dark:ring-input",
      )}
    >
      <WithTooltip
        label={
          main
            ? `Your main schedule for ${term}: Chat, Plan, Todo and your calendar use it.${active ? " Double-click to rename." : ""}`
            : active
              ? "Double-click to rename"
              : `Open ${plan.name}`
        }
      >
        <button
          type="button"
          aria-current={active ? "true" : undefined}
          // Named for the plan alone; being main is its description.
          aria-describedby={main ? mainNote : undefined}
          onClick={onOpen}
          onDoubleClick={() => onRename("double-click")}
          className={cn(
            // Never narrower than a thumb, however long the other tabs are.
            // The name truncates, not the button, whose touch area (styles.css)
            // reaches past its edges. It fills its tab, under the open
            // tab's … too, so no strip of a held tab is dead (P1).
            // No cap of its own: a name is cut only where the bar is out
            // of room (`cap`), never beside room to spare (review round
            // 10: "Engineering heavy…" at 184px with 100px free).
            "flex h-7 min-w-11 grow items-center gap-1 text-sm outline-offset-[-2px]",
            RADIUS.control,
            // The mark starts the main plan's tab, so it takes a little less room before it.
            main ? "pl-2" : "pl-2.5",
            // Every tab keeps the …'s room at its end, so opening one never
            // resizes it (R-A).
            "pr-8",
            active ? "font-medium" : "text-muted hover:text-fg",
          )}
        >
          {main ? <MainPlanMark /> : null}
          {/* The name, over the room it takes in medium (unseen, its words
              drawn by CSS so the page has them once), so the open tab's
              weight never widens it (R-C). */}
          <span className="grid min-w-0 grid-cols-[minmax(0,auto)]">
            <span className="truncate [grid-area:1/1]">{plan.name}</span>
            <span
              aria-hidden="true"
              data-name-reserve=""
              data-words={plan.name}
              className="invisible h-0 overflow-hidden whitespace-nowrap font-medium [grid-area:1/1] before:content-[attr(data-words)]"
            />
          </span>
        </button>
      </WithTooltip>
      <ActionMenu
        title={plan.name}
        tooltip="Schedule options"
        className="max-w-[300px]"
        // The rename field takes focus instead of the menu button.
        finalFocus={() => {
          const sent = renaming.current;
          renaming.current = false;
          return sent ? false : null;
        }}
        trigger={
          <button
            type="button"
            aria-label={`${plan.name} options`}
            // The kit's ghost icon button at the bar's 28px, over the
            // tab's end, in the room every tab keeps for it: shown on the
            // open tab, and on another under the pointer or with focus,
            // as a browser tab's close button.
            className={cn(
              buttonVariants({ variant: "ghost", size: "icon-sm" }),
              "absolute top-0 right-0 z-10 text-muted max-md:size-7",
              !active &&
                "invisible group-focus-within/tab:visible group-hover/tab:visible data-popup-open:visible",
            )}
          >
            {/* An ellipsis, not a chevron: the term beside the tabs has
                  the bar's one chevron, which switches, and this is the
                  plan's own options (the owner, 2026-12-07: two chevrons
                  that did different things "doesn't feel congruent"). */}
            <Ellipsis size={14} aria-hidden="true" />
          </button>
        }
      >
        {/* The same action has the same icon in every menu: these are
              Plan's and the phone's (docs/RULES.md, K6). */}
        <ActionMenuItem
          icon={<Pencil aria-hidden="true" />}
          onSelect={() => {
            renaming.current = true;
            onRename("menu");
          }}
        >
          Rename
        </ActionMenuItem>
        <ActionMenuItem
          icon={<Copy aria-hidden="true" />}
          onSelect={() => copyPlan(plan.id)}
        >
          Duplicate
        </ActionMenuItem>
        {drafts && !main ? (
          <ActionMenuItem
            icon={
              <span className="flex size-4 items-center justify-center">
                <MainPlanMark />
              </span>
            }
            // Its tooltip, not a line under it: one 32px item among the
            // menu's others (review r10; docs/RULES.md, K5).
            tooltip={`Chat, Plan, Todo and your calendar will use ${plan.name} for ${term}.`}
            onSelect={() => makeMainPlan(plan.id, "menu")}
          >
            Make main schedule
          </ActionMenuItem>
        ) : null}
        <ActionMenuItem
          icon={<Trash2 aria-hidden="true" />}
          variant="destructive"
          confirm={`Delete ${plan.name}?`}
          onSelect={() => deletePlan(plan.id)}
        >
          Delete
        </ActionMenuItem>
      </ActionMenu>
    </li>
  );
}

/** Inline rename: Enter or clicking away saves, Esc cancels. */
export function RenameInput({
  plan,
  onDone,
}: {
  plan: Plan;
  onDone: (name: string | null) => void;
}) {
  const done = useRef(false);
  const finish = (name: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(name);
  };
  return (
    <WithTooltip label="Enter to save, Esc to cancel">
      <input
        // biome-ignore lint/a11y/noAutofocus: it appears because the person asked to rename
        autoFocus
        aria-label="Schedule name"
        defaultValue={plan.name}
        maxLength={60}
        onFocus={(event) => event.currentTarget.select()}
        onBlur={(event) => finish(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            finish(event.currentTarget.value);
          } else if (event.key === "Escape") {
            // Handled here, so the shell's Esc (drill back) skips it.
            event.preventDefault();
            finish(null);
          }
        }}
        // The kit's field, at the bar's 28px at every width, as wide as
        // the name in it, so it shows the name from its start as you type
        // (review round 10: 128×32 at y = 8, showing "ing heavy option").
        className={cn(
          FIELD_CLASS,
          "h-7 w-32 max-w-[min(100%,24rem)] px-2.5 md:h-7 supports-[field-sizing:content]:w-auto supports-[field-sizing:content]:min-w-32 supports-[field-sizing:content]:[field-sizing:content]",
        )}
      />
    </WithTooltip>
  );
}

function OverflowMenu({
  plans,
  mainId,
  onOpen,
}: {
  plans: readonly Plan[];
  /** The marked main plan, when it's one of these. */
  mainId: string | undefined;
  onOpen: (id: string) => void;
}) {
  return (
    <ActionMenu
      title="More schedules"
      tooltip="More schedules"
      trigger={
        <button
          type="button"
          aria-label={`${plans.length} more ${plans.length === 1 ? "schedule" : "schedules"}`}
          data-glide-item=""
          className={cn(
            buttonVariants({ variant: "ghost", size: "sm" }),
            "tnum h-7 text-muted max-md:min-h-7",
          )}
        >
          {plans.length} more
          <ChevronDown size={12} aria-hidden="true" />
        </button>
      }
    >
      {plans.map((p) => (
        <ActionMenuItem
          key={p.id}
          icon={p.id === mainId ? <MainPlanMark /> : undefined}
          onSelect={() => onOpen(p.id)}
        >
          {p.name}
          {p.id === mainId ? (
            <span className="sr-only">, your main schedule</span>
          ) : null}
        </ActionMenuItem>
      ))}
    </ActionMenu>
  );
}

function NewPlanMenu({
  termId,
  current,
}: {
  termId: TermId;
  current: Plan | undefined;
}) {
  const generating = useRef(false);
  return (
    <ActionMenu
      title="New schedule"
      tooltip="New schedule"
      // As wide as its items need, each hint on one line (review round 9:
      // at 220px "Copy of …"'s hint ran to three lines beside items of
      // one), never wider than the window, and a whole pixel wide
      // (docs/RULES.md, L6; review round 11: 241.52px).
      className="w-whole min-w-[220px] max-w-[calc(100vw-2rem)]"
      // Generate's course field takes focus instead of the + button, once
      // the menu has let go of it.
      finalFocus={() => {
        const sent = generating.current;
        generating.current = false;
        if (!sent) return null;
        useUi.getState().requestFocus("generate");
        return false;
      }}
      trigger={
        <button
          type="button"
          aria-label="New schedule"
          data-glide-item=""
          className={cn(
            // The bar's one height (docs/RULES.md, L6).
            buttonVariants({ variant: "ghost", size: "icon-sm" }),
            "text-muted max-md:size-7",
          )}
        >
          <Plus size={15} aria-hidden="true" />
        </button>
      }
    >
      <ActionMenuItem
        icon={<Plus aria-hidden="true" />}
        hint="No courses yet"
        onSelect={() => createEmptyPlan(termId)}
      >
        Empty schedule
      </ActionMenuItem>
      {current ? (
        <ActionMenuItem
          icon={<Copy aria-hidden="true" />}
          hint="Try changes without losing this one"
          onSelect={() => copyPlan(current.id)}
        >
          Copy of {current.name}
        </ActionMenuItem>
      ) : null}
      <ActionMenuItem
        icon={<Layers aria-hidden="true" />}
        hint="From a list of courses"
        onSelect={() => {
          generating.current = true;
          openGenerate();
        }}
      >
        Generate schedules…
      </ActionMenuItem>
    </ActionMenu>
  );
}
