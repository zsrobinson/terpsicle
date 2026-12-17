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
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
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
import {
  ActionContextMenu,
  ActionMenu,
  ActionMenuGroup,
  ActionMenuItem,
  ActionMenuRadioGroup,
  ActionMenuRadioItem,
  ActionMenuSeparator,
} from "~/ui/action-menu";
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
import { useStripLayout } from "./bar-room";
import { PLAN_TAB_OPEN, planTabWords } from "./plan-tab-face";
import { PlanTabsPlaceholder } from "./term-slot";

// Plan tabs in the top bar (SPEC §2, §3.1): one … after the tabs acts on
// the open schedule (Rename, Duplicate, Make main plan, Delete), and a
// right click on a tab opens the same menu for that tab; double-click
// renames in place, tabs past the room the bar has go into a "N more"
// menu, and `+` offers Empty / Copy / Generate. With two or more plans,
// the main plan's tab carries a small red square (V2 §5.5); the others
// are drafts.
//
// Opening a tab never resizes it (docs/RULES.md, R-A and R-C), as a
// browser's tab strip: every tab keeps the room its name takes in medium
// (the open tab's weight, C3), and nothing else. Tabs fill the tab area
// from the left, each its whole name; one that doesn't fit whole is in "N
// more", and opened from there it takes the last tab's place, which goes
// into "N more" (the owner, review round 15). The …, "N more" and + sit
// right after the last tab, 4px on (the owner, review round 16): where some
// are in "N more", the last tab's place is as wide as the widest name that
// can stand in it (the tabs behind "N more" and the one they'd displace),
// so no switch moves them; with none behind it, no wider than its name.
// How many tabs show is the window's width and the schedules' alone
// (./bar-room), whichever is open.

/**
 * Which plans get a tab: the first `maxVisible`, whichever is open. The
 * open schedule, where it's past them, is named by the overflow control at
 * the strip's end instead, so opening it moves no tab, …, or + (review
 * round 17: the place held for it made a 234px pill around 71px of name).
 */
export function splitTabs(
  plans: readonly Plan[],
  maxVisible: number,
): { visible: readonly Plan[]; overflow: readonly Plan[] } {
  if (plans.length <= maxVisible) return { visible: plans, overflow: [] };
  const room = Math.max(0, maxVisible);
  return { visible: plans.slice(0, room), overflow: plans.slice(room) };
}

export function PlanTabs({ termId }: { termId: TermId }) {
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
  const nav = useRef<HTMLElement>(null);
  const measure = useRef<HTMLDivElement>(null);
  // How many tabs show and each slot's width, from the window's width and
  // the schedules alone (./bar-room): every tab whole, the rest in "N more".
  const layout = useStripLayout(
    nav,
    measure,
    `${plans.map((p) => p.name).join("\n")}\n${marked ?? ""}`,
    held,
  );
  // The tabs' width, for their placeholder's on the next first paint.
  const tabsWidth = useRememberedTabsWidth(held);
  const { visible, overflow } = splitTabs(plans, layout?.shown ?? plans.length);
  const active = plans.find((p) => p.id === activeId);

  const rename = (id: string, via: "menu" | "double-click") =>
    setEditing({ id, via });
  // Renaming the open schedule where it's behind the overflow control.
  const pillRenaming =
    active !== undefined &&
    editing?.id === active.id &&
    overflow.includes(active);
  const renamingFromMenu = useRef(false);

  return (
    // A list of buttons, not an ARIA tablist: the open plan's … menu button
    // sits after the tabs, and a tablist may hold nothing but tabs. The open
    // plan is `aria-current`. Its hover is the bar's start's one gliding
    // fill (~/components/app-bar), which slides here from the term.
    <nav
      ref={nav}
      aria-label="Schedules"
      // The whole of the tab area: the tabs from the left, the open
      // schedule's …, "N more" and + right after them (the owner, review
      // round 16).
      className="relative flex min-w-0 flex-1 items-center gap-1"
    >
      {hydrated ? (
        <>
          {/* Every schedule's whole tab, and "N more", unseen: what the
              strip is laid out from (./bar-room). */}
          <div
            ref={measure}
            aria-hidden="true"
            inert
            className="pointer-events-none invisible absolute top-0 left-0 flex h-0 items-start gap-1 overflow-hidden"
          >
            {plans.map((plan) => (
              <span
                key={plan.id}
                data-measure-tab={plan.id}
                className="flex shrink-0"
              >
                <span className={tabButtonClass(plan.id === marked, true)}>
                  {plan.id === marked ? <MainPlanMark /> : null}
                  <span className="whitespace-nowrap">{plan.name}</span>
                </span>
              </span>
            ))}
            <span data-measure-more="" className="flex shrink-0">
              <span className={MORE_CLASS}>
                0 more
                <ChevronDown size={12} aria-hidden="true" />
              </span>
            </span>
            {/* The overflow control naming each schedule, as it does the
                open one when that's behind it, and its "+N". */}
            {plans.map((plan) => (
              <span
                key={plan.id}
                data-measure-pill={plan.id}
                className="flex shrink-0"
              >
                <span className={OPEN_OVER_CLASS}>
                  {plan.id === marked ? <MainPlanMark /> : null}
                  <span className={PILL_NAME}>{plan.name}</span>
                  <ChevronDown size={12} aria-hidden="true" />
                </span>
              </span>
            ))}
            <span data-measure-plus="" className="flex shrink-0">
              <span className={PLUS_CLASS}>+0</span>
            </span>
          </div>
          {layout === null && !held ? (
            <PlanTabsPlaceholder />
          ) : (
            <ul ref={tabsWidth} className="flex min-w-0 items-center gap-1">
              {visible.map((plan, place) => {
                // Its place's width: its own name's, or the last place's,
                // the widest that can stand in it (./bar-room).
                const own =
                  layout?.slots[place] ?? layout?.widths[plans.indexOf(plan)];
                return (
                  <PlanTab
                    key={plan.id}
                    plan={plan}
                    active={plan.id === activeId}
                    main={plan.id === marked}
                    mainNote={mainNote}
                    drafts={marked !== undefined}
                    width={own}
                    renaming={editing?.id === plan.id}
                    onOpen={() => openPlan(termId, plan.id)}
                    onRename={(via) => rename(plan.id, via)}
                    onRenamed={(name) => {
                      if (name !== null && editing)
                        renamePlan(plan.id, name, editing.via);
                      // A new name lays the strip out again (./bar-room).
                      setEditing(null);
                    }}
                  />
                );
              })}
            </ul>
          )}
          {/* One … for the open schedule, right after the tabs (the owner,
              review round 13), where every tab shows: no tab holds room
              for one of its own. Where some are behind the overflow
              control, that one control holds the open schedule's actions
              too (review round 20: a … after Plan A's tab, for a schedule
              behind it, read as Plan A's), whichever is open (R-A). */}
          {active && overflow.length === 0 ? (
            <ScheduleMenu
              plan={active}
              main={active.id === marked}
              drafts={marked !== undefined}
              onRename={() => rename(active.id, "menu")}
            />
          ) : null}
          <NewPlanMenu termId={termId} current={active} />
          {/* Last, so what it says changing moves nothing in the strip.
              Renaming the open schedule where it's behind it, the field
              stands in its place, as a tab's does in the tab's. */}
          {overflow.length > 0 && pillRenaming && active ? (
            <RenameInput
              plan={active}
              onDone={(name) => {
                if (name !== null && editing)
                  renamePlan(active.id, name, editing.via);
                setEditing(null);
              }}
            />
          ) : null}
          {overflow.length > 0 ? (
            <OverflowMenu
              plans={overflow}
              open={active && overflow.includes(active) ? active : undefined}
              hidden={pillRenaming}
              actions={
                active ? (
                  <ScheduleActions
                    plan={active}
                    main={active.id === marked}
                    drafts={marked !== undefined}
                    onRename={() => {
                      renamingFromMenu.current = true;
                      rename(active.id, "menu");
                    }}
                  />
                ) : null
              }
              // The rename field takes focus instead of the menu's button.
              finalFocus={() => {
                const sent = renamingFromMenu.current;
                renamingFromMenu.current = false;
                return sent ? false : null;
              }}
              current={active?.name}
              mainId={marked}
              onOpen={(id) => openPlan(termId, id)}
            />
          ) : null}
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
 * A tab's words and padding, the same on the tab and its unseen measure:
 * the main schedule's mark first, a little less room before it, and its
 * name's padding and nothing more (the open schedule's … is after the
 * tabs, review round 13). `medium`: in the open tab's weight, the room
 * every tab keeps (R-C).
 */
function tabButtonClass(main: boolean, medium: boolean) {
  return cn(
    "flex h-7 min-w-11 items-center gap-1 text-sm",
    main ? "pl-2" : "pl-2.5",
    "pr-2.5",
    medium && "font-medium",
  );
}

/** "N more"'s look, on the button and its measure. */
const MORE_CLASS = cn(
  buttonVariants({ variant: "ghost", size: "sm" }),
  "tnum h-7 text-muted max-md:min-h-7",
);

/**
 * The overflow control where it names the open schedule: the open tab's
 * look (raised, its name medium), with the chevron its menu has.
 */
const OPEN_OVER_CLASS = cn(
  tabButtonClass(false, true),
  "gap-1 pr-2",
  RADIUS.control,
);

/** The count of the others behind it, beside the open schedule's name. */
const PLUS_CLASS = "tnum text-muted text-sm";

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
      // The tabs' own width, not the tab area's they fill from the left.
      const last = list.lastElementChild?.getBoundingClientRect().right;
      const width = (last ?? 0) - list.getBoundingClientRect().left;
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
  width,
  renaming,
  onOpen,
  onRename,
  onRenamed,
}: {
  plan: Plan;
  active: boolean;
  /** The id of the words that say it's the main plan. */
  mainNote: string;
  /** The term's main plan, with two or more plans (so it's marked). */
  main: boolean;
  /** The term has two or more plans: a draft's menu offers Make main plan. */
  drafts: boolean;
  /** Its whole width, in whole pixels (./bar-room). */
  width: number | undefined;
  /** Its name is being edited, in its place. */
  renaming: boolean;
  onOpen: () => void;
  onRename: (via: "menu" | "double-click") => void;
  onRenamed: (name: string | null) => void;
}) {
  const term = termLabel(plan.termId);
  // A right click on the tab opens the open schedule's … menu for this one
  // (the owner, review round 13), as a browser's tab does. Renaming, the
  // field takes the tab's place inside the same right-click menu's target,
  // so the menu that sent it closes in place and leaves it focused.
  const tab = renaming ? (
    <li className="flex">
      <RenameInput plan={plan} onDone={onRenamed} />
    </li>
  ) : (
    <li
      data-glide-item=""
      data-plan-id={plan.id}
      style={{
        // Its whole name's width, on a whole pixel, as measured (L6).
        width,
      }}
      // The open tab, raised: the bar's fill slides on under it rather than
      // fading out beside it (docs/RULES.md, M1), hidden by its paper.
      data-state={active ? "current" : undefined}
      className={cn(
        // Rhea's toggle at the bar's one height, a 28px pill (docs/RULES.md,
        // R1 and L6). As wide as its name, on whole pixels (L6).
        "relative flex h-7 w-whole shrink-0 items-center transition-colors",
        RADIUS.control,
        // The open plan: Rhea's active trigger, raised onto paper with a
        // small shadow (in dark, the field's edge), its name medium; the
        // others plain, with the weak gliding hover (docs/RULES.md, C4).
        // The landing page's demo draws the same (./plan-tab-face).
        active && PLAN_TAB_OPEN,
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
            // Never narrower than a thumb. It fills its tab (P1). Its name
            // is whole: a tab that doesn't fit whole is in "N more" (the
            // owner, review round 15).
            tabButtonClass(main, false),
            "grow outline-offset-[-2px]",
            RADIUS.control,
            planTabWords(active),
          )}
        >
          {main ? <MainPlanMark /> : null}
          {/* The name, over the room it takes in medium (unseen, its words
              drawn by CSS so the page has them once), so the open tab's
              weight never widens it (R-C). */}
          <span className="grid min-w-0 grid-cols-[minmax(0,auto)]">
            {/* Never cut: the tab is its whole name's width (./bar-room). */}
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
    </li>
  );
  return (
    <ActionContextMenu target={tab} title={plan.name} className="max-w-[300px]">
      <ScheduleActions
        plan={plan}
        main={main}
        drafts={drafts}
        onRename={() => onRename("menu")}
      />
    </ActionContextMenu>
  );
}

/**
 * The open schedule's … (the owner, review round 13): one button right
 * after the tabs, the kit's ghost icon button at the bar's 28px, with what
 * a right click on a tab offers for that tab.
 */
function ScheduleMenu({
  plan,
  main,
  drafts,
  onRename,
}: {
  plan: Plan;
  main: boolean;
  drafts: boolean;
  onRename: () => void;
}) {
  const renaming = useRef(false);
  return (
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
          data-glide-item=""
          data-schedule-menu=""
          className={cn(
            buttonVariants({ variant: "ghost", size: "icon-sm" }),
            "shrink-0 text-muted max-md:size-7",
          )}
        >
          {/* An ellipsis, not a chevron: the term beside the tabs has the
              bar's one chevron, which switches, and this is the plan's own
              options (the owner, 2026-12-07: two chevrons that did
              different things "doesn't feel congruent"). */}
          <Ellipsis size={14} aria-hidden="true" />
        </button>
      }
    >
      {/* Headed by the schedule's name, as the right click's menu is: the
          … sits apart from its tab, so the menu says which schedule it's
          for (the owner, review round 14: a hidden name read as nothing).
          On a phone the sheet's title says it. */}
      <ActionMenuGroup label={plan.name}>
        <ScheduleActions
          plan={plan}
          main={main}
          drafts={drafts}
          onRename={() => {
            renaming.current = true;
            onRename();
          }}
        />
      </ActionMenuGroup>
    </ActionMenu>
  );
}

/** What can be done with one schedule: its … menu's and its tab's right click's. */
function ScheduleActions({
  plan,
  main,
  drafts,
  onRename,
}: {
  plan: Plan;
  main: boolean;
  drafts: boolean;
  onRename: () => void;
}) {
  const term = termLabel(plan.termId);
  return (
    <>
      {/* The same action has the same icon in every menu: these are
          Plan's and the phone's (docs/RULES.md, K6). */}
      <ActionMenuItem icon={<Pencil aria-hidden="true" />} onSelect={onRename}>
        Rename
      </ActionMenuItem>
      <ActionMenuItem
        icon={<Copy aria-hidden="true" />}
        onSelect={() => copyPlan(plan.id)}
      >
        Duplicate
      </ActionMenuItem>
      {/* With drafts to choose between, on every schedule's menu, the
          main one's too, where it's already done: the … and a right
          click list the same items whichever schedule is open (the
          owner, review round 14: the …'s menu on the main schedule
          lacked it). */}
      {drafts ? (
        <ActionMenuItem
          icon={
            <span className="flex size-4 items-center justify-center">
              <MainPlanMark />
            </span>
          }
          disabled={main}
          // Its tooltip, not a line under it: one 32px item among the
          // menu's others (review r10; docs/RULES.md, K5).
          tooltip={
            main
              ? `${plan.name} is your main schedule for ${term}: Chat, Plan, Todo and your calendar use it.`
              : `Chat, Plan, Todo and your calendar will use ${plan.name} for ${term}.`
          }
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
    </>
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

/**
 * The open schedule's name in the overflow control, where its tab has no
 * room: cut at 8rem with "…" (the coordinator, review rounds 19 and 20). The
 * control holds the room of the widest it can say, so a switch moves
 * nothing (R-A); held at any name's whole width, it left a 200px hole
 * beside a problem count folded to its glyph. Its label, its tooltip and
 * the menu say the name whole: the one place a name is cut (docs/RULES.md,
 * R-A).
 */
const PILL_NAME = "max-w-32 truncate whitespace-nowrap";

function OverflowMenu({
  plans,
  open,
  hidden,
  actions,
  finalFocus,
  current,
  mainId,
  onOpen,
}: {
  plans: readonly Plan[];
  /** Its button unseen, while the rename field stands in its place. */
  hidden: boolean;
  /** Where focus goes as the menu closes (`ActionMenu`'s). */
  finalFocus: () => false | null;
  /**
   * What can be done with the open schedule (`ScheduleActions`): the
   * strip's one control for it where some schedules are behind this one,
   * headed by its name.
   */
  actions: ReactNode;
  /** The open schedule's name, for the actions' heading. */
  current: string | undefined;
  /**
   * The open schedule, where even its tab has no room in the bar: the
   * button names it, so a screen reader still hears which one is open
   * (the owner, review round 15).
   */
  open?: Plan;
  /** The marked main plan, when it's one of these. */
  mainId: string | undefined;
  onOpen: (id: string) => void;
}) {
  // The others behind it, where it names the open one.
  const others = open ? plans.length - 1 : plans.length;
  return (
    <ActionMenu
      title="More schedules"
      finalFocus={finalFocus}
      // Its name whole where the pill cuts it (`PILL_NAME`).
      tooltip={
        open
          ? `${open.name}: options and more schedules`
          : current
            ? `${current} options · more schedules`
            : "More schedules"
      }
      trigger={
        <button
          type="button"
          aria-label={`${plans.length} more ${plans.length === 1 ? "schedule" : "schedules"}${open ? `, ${open.name} open` : ""}`}
          aria-current={open ? "true" : undefined}
          data-glide-item=""
          data-state={open ? "current" : undefined}
          className={cn(
            open
              ? cn(OPEN_OVER_CLASS, PLAN_TAB_OPEN, planTabWords(true))
              : MORE_CLASS,
            hidden && "hidden",
          )}
        >
          {open ? (
            <>
              {open.id === mainId ? <MainPlanMark /> : null}
              <span className={PILL_NAME}>{open.name}</span>
              {others > 0 ? (
                <span aria-hidden="true" className={PLUS_CLASS}>
                  +{others}
                </span>
              ) : null}
            </>
          ) : (
            <>{plans.length} more</>
          )}
          <ChevronDown size={12} aria-hidden="true" />
        </button>
      }
    >
      {/* The open schedule's actions first, headed by its name, as its …
          menu is where every tab shows. */}
      {actions && current ? (
        <>
          <ActionMenuGroup label={current}>{actions}</ActionMenuGroup>
          <ActionMenuSeparator />
        </>
      ) : null}
      {/* A pick-one list: the open schedule, where it's one of these,
          checked and in medium, as every menu marks what's picked (C3;
          review round 18: nothing said which was open). */}
      <ActionMenuRadioGroup value={open?.id ?? ""} onValueChange={onOpen}>
        {plans.map((p) => (
          <ActionMenuRadioItem
            key={p.id}
            value={p.id}
            icon={p.id === mainId ? <MainPlanMark /> : undefined}
          >
            {p.name}
            {p.id === mainId ? (
              <span className="sr-only">, your main schedule</span>
            ) : null}
          </ActionMenuRadioItem>
        ))}
      </ActionMenuRadioGroup>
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
