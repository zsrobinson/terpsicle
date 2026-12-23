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
import {
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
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
import { BAR_PICKER, buttonVariants } from "~/ui/button";
import { FIELD_CLASS } from "~/ui/input";
import { ROW_COVER } from "~/ui/list-row";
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

// The schedules in the top bar (SPEC §2, §3.1): a tab each; what doesn't fit in
// one "N more" picker; then the open schedule's ⋯ (also a tab's right click)
// and + (Empty, Copy, Generate). A chevron is only on a picker, and options are
// always the ⋯. Double-click renames in place. With two or more schedules the
// main one carries a small red square (V2 §5.5).
//
// Opening a tab never resizes it: every tab keeps the room its name takes in
// the open tab's medium weight. How many show is the window's width and the
// schedules' alone (./bar-room), whichever is open.

/**
 * Which plans get a tab: the first `maxVisible`, whichever is open. The
 * open schedule, where it's past them, is named by the overflow picker
 * instead, so opening it moves no tab.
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
  // Deleted on another device meanwhile: its field went with it, unsaved.
  if (editing && !plans.some((p) => p.id === editing.id)) setEditing(null);
  // This browser's schedules are still being read: no tab yet, no + where the
  // first tab will be, and nothing measured, so the bar keeps the level its
  // first frame drew (./bar-room).
  const hydrated = useWorkspace((s) => s.hydrated);
  const held = editing !== null || !hydrated;
  const nav = useRef<HTMLElement>(null);
  const measure = useRef<HTMLDivElement>(null);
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
  const renamed = useRef<string | null>(null);
  // Its tab, or the open schedule's … where that's behind the picker.
  const focusAfter = useFocusAfterRename(editing !== null, () => {
    const tab = [
      ...(nav.current?.querySelectorAll<HTMLElement>("[data-plan-id]") ?? []),
    ].find((li) => li.dataset.planId === renamed.current);
    return (
      tab?.querySelector("button") ??
      nav.current?.querySelector<HTMLElement>("[data-schedule-menu]")
    );
  });
  const finishRename = (id: string, name: string | null, keyed: boolean) => {
    if (name !== null && editing) renamePlan(id, name, editing.via);
    renamed.current = id;
    focusAfter(keyed);
    // A new name lays the strip out again (./bar-room).
    setEditing(null);
  };
  // Renaming the open schedule where it's behind the overflow control.
  const pillRenaming =
    active !== undefined &&
    editing?.id === active.id &&
    overflow.includes(active);

  return (
    // A list of buttons, not an ARIA tablist: the open plan's … menu button
    // sits after the tabs, and a tablist may hold nothing but tabs. The open
    // plan is `aria-current`.
    <nav
      ref={nav}
      aria-label="Schedules"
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
                <span className={tabButtonClass(true)}>
                  {plan.id === marked ? <MainPlanMark /> : null}
                  <span className="whitespace-nowrap">{plan.name}</span>
                </span>
              </span>
            ))}
            <span data-measure-more="" className="flex shrink-0">
              <span className={MORE_CLASS}>
                0 more
                <ChevronDown data-icon="inline-end" aria-hidden="true" />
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
                <span className={MORE_CLASS}>
                  {plan.id === marked ? <MainPlanMark /> : null}
                  <span className={PILL_NAME}>{plan.name}</span>
                  <ChevronDown data-icon="inline-end" aria-hidden="true" />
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
              {visible.map((plan) => (
                <PlanTab
                  key={plan.id}
                  plan={plan}
                  active={plan.id === activeId}
                  main={plan.id === marked}
                  mainNote={mainNote}
                  drafts={marked !== undefined}
                  width={layout?.widths[plans.indexOf(plan)]}
                  renaming={editing?.id === plan.id}
                  onOpen={() => openPlan(termId, plan.id)}
                  onRename={(via) => rename(plan.id, via)}
                  onRenamed={(name, keyed) =>
                    finishRename(plan.id, name, keyed)
                  }
                />
              ))}
            </ul>
          )}
          {/* Renaming the open schedule where it's behind the picker, the
              field stands in its place, as a tab's does in the tab's. */}
          {pillRenaming && active ? (
            <RenameOver>
              <RenameInput
                plan={active}
                onDone={(name, keyed) => finishRename(active.id, name, keyed)}
              />
            </RenameOver>
          ) : null}
          {overflow.length > 0 ? (
            <span className={cn("flex min-w-0", pillRenaming && "invisible")}>
              <OverflowMenu
                plans={overflow}
                open={active && overflow.includes(active) ? active : undefined}
                mainId={marked}
                onOpen={(id) => openPlan(termId, id)}
              />
            </span>
          ) : null}
          {active ? (
            <ScheduleMenu
              plan={active}
              main={active.id === marked}
              drafts={marked !== undefined}
              onRename={() => rename(active.id, "menu")}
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
 * A tab's words and padding, the same on the tab and its unseen measure.
 * `medium`: in the open tab's weight, the room every tab keeps.
 */
function tabButtonClass(medium: boolean) {
  return cn(
    "flex h-7 min-w-11 items-center gap-1.5 px-2.5 text-sm",
    medium && "font-medium",
  );
}

/** The overflow picker's look, "N more" or the open schedule's name. */
const MORE_CLASS = cn(BAR_PICKER, "tnum px-2.5 text-muted hover:text-fg");

/** The count of the others behind it, beside the open schedule's name. */
const PLUS_CLASS = "tnum font-normal text-muted text-sm";

/**
 * Keeps the tabs' width in the frame snapshot (~/lib/boot-hints, `plans`), for
 * the placeholder the next first paint draws in their place (./term-slot): not
 * while they're held or being renamed.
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
  onRenamed: (name: string | null, keyed: boolean) => void;
}) {
  const term = termLabel(plan.termId);
  // A right click on the tab opens the open schedule's … menu for this one.
  // Renaming, the field takes the tab's place inside the same right-click
  // menu's target, so the menu that sent it closes in place and leaves it
  // focused.
  const tab = renaming ? (
    <li className="flex h-7 shrink-0" style={{ width }}>
      <RenameOver>
        <RenameInput plan={plan} onDone={onRenamed} />
      </RenameOver>
    </li>
  ) : (
    <li
      data-glide-item=""
      data-plan-id={plan.id}
      style={{
        // Its whole name's width, on a whole pixel, as measured.
        width,
      }}
      data-state={active ? "current" : undefined}
      className={cn(
        "relative flex h-7 w-whole shrink-0 items-center transition-colors hover:bg-hover-weak",
        RADIUS.control,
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
          data-private=""
          aria-current={active ? "true" : undefined}
          // Named for the plan alone; being main is its description.
          aria-describedby={main ? mainNote : undefined}
          onClick={onOpen}
          onDoubleClick={() => onRename("double-click")}
          className={cn(
            tabButtonClass(false),
            "grow",
            ROW_COVER,
            planTabWords(active),
          )}
        >
          {main ? <MainPlanMark /> : null}
          {/* The name, over the room it takes in medium (unseen, its words
              drawn by CSS so the page has them once), so the open tab's
              weight never widens it (RULES §1). */}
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

/** The open schedule's ⋯: what a right click on its tab offers too. */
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
          data-private=""
          aria-label={`${plan.name} options`}
          data-glide-item=""
          data-schedule-menu=""
          className={cn(
            buttonVariants({ variant: "ghost", size: "icon-sm" }),
            "shrink-0 text-muted max-md:size-7",
          )}
        >
          <Ellipsis size={16} aria-hidden="true" />
        </button>
      }
    >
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

/**
 * What can be done with one schedule: its … menu's, its tab's right click's
 * and the Courses header's, which adds its own before Delete.
 */
export function ScheduleActions({
  plan,
  main,
  drafts,
  onRename,
  children,
}: {
  plan: Plan;
  main: boolean;
  drafts: boolean;
  onRename: () => void;
  children?: ReactNode;
}) {
  const term = termLabel(plan.termId);
  return (
    <>
      {/* The same action has the same icon in every menu: these are
          Plan's and the phone's (docs/RULES.md). */}
      <ActionMenuItem icon={<Pencil aria-hidden="true" />} onSelect={onRename}>
        Rename
      </ActionMenuItem>
      <ActionMenuItem
        icon={<Copy aria-hidden="true" />}
        onSelect={() => copyPlan(plan.id)}
      >
        Duplicate
      </ActionMenuItem>
      {/*
       * With drafts to choose between, on every schedule's menu, the main one's
       * too, where it's already done: the … and a right click list the same
       * items whichever schedule is open.
       */}
      {drafts ? (
        <ActionMenuItem
          icon={
            <span className="flex size-4 items-center justify-center">
              <MainPlanMark />
            </span>
          }
          disabled={main}
          // Its tooltip, not a line under it: one 32px item among the menu's
          // others.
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
      {children}
      <ActionMenuSeparator />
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

/**
 * The rename field's place in the strip: over what's beside it, from the tab's
 * own start to the strip's end at most, so a long name shows whole and nothing
 * in the bar moves. Its far edge fades into what it covers.
 */
function RenameOver({ children }: { children: ReactNode }) {
  return (
    <span className="absolute z-10 flex max-w-full after:pointer-events-none after:absolute after:inset-y-0 after:left-full after:w-6 after:bg-linear-to-r after:from-chrome after:to-transparent">
      {children}
    </span>
  );
}

/**
 * Where focus goes once Enter or Esc takes the rename field away: `target`,
 * rather than the top of the page. A click elsewhere keeps its own focus. A
 * longer name can then send its tab behind the picker, focus and all, so
 * where that's gone it's given once more.
 * Call what it returns with the field's `keyed`.
 */
export function useFocusAfterRename(
  renaming: boolean,
  target: () => HTMLElement | null | undefined,
): (keyed: boolean) => void {
  const owed = useRef(false);
  const given = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (renaming) return;
    if (owed.current) {
      owed.current = false;
      given.current = target() ?? null;
      given.current?.focus();
      // The strip lays out again in this same task. Later, focus is the
      // person's: a tab that goes then doesn't give it to another control.
      setTimeout(() => {
        given.current = null;
      });
    } else if (given.current && !given.current.isConnected) {
      given.current = null;
      if (document.activeElement === document.body) target()?.focus();
    }
  });
  return (keyed) => {
    owed.current = keyed;
  };
}

/** Inline rename: Enter or clicking away saves, Esc cancels. */
export function RenameInput({
  plan,
  onDone,
}: {
  plan: Plan;
  /** `keyed`: by Enter or Esc, so focus has nowhere to go but back. */
  onDone: (name: string | null, keyed: boolean) => void;
}) {
  const done = useRef(false);
  const finish = (name: string | null, keyed: boolean) => {
    if (done.current) return;
    done.current = true;
    onDone(name, keyed);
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
        onBlur={(event) => finish(event.currentTarget.value, false)}
        onKeyDown={(event) => {
          // An input method's own Enter or Esc, for the character it's on.
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Enter") {
            event.preventDefault();
            finish(event.currentTarget.value, true);
          } else if (event.key === "Escape") {
            // Handled here, so the shell's Esc (drill back) skips it.
            event.preventDefault();
            finish(null, true);
          }
        }}
        // The kit's field, at the bar's 28px at every width, as wide as the
        // name in it, so it shows the name from its start as you type.
        className={cn(
          FIELD_CLASS,
          "h-7 w-32 max-w-[min(100%,24rem)] px-2.5 md:h-7 supports-[field-sizing:content]:w-auto supports-[field-sizing:content]:min-w-32 supports-[field-sizing:content]:[field-sizing:content]",
        )}
      />
    </WithTooltip>
  );
}

/**
 * The open schedule's name in the overflow picker, where its tab has no
 * room: cut at 8rem, and whole in the picker's tooltip and menu.
 */
const PILL_NAME = "min-w-0 max-w-32 truncate whitespace-nowrap";

/** The schedules with no room for a tab: "2 more", or the open one's name. */
function OverflowMenu({
  plans,
  open,
  mainId,
  onOpen,
}: {
  plans: readonly Plan[];
  /** The open schedule, where it's one of these: the picker names it. */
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
      tooltip={open ? `${open.name} · more schedules` : "More schedules"}
      trigger={
        <button
          type="button"
          data-private=""
          aria-label={`${plans.length} more ${plans.length === 1 ? "schedule" : "schedules"}${open ? `, ${open.name} open` : ""}`}
          aria-current={open ? "true" : undefined}
          data-glide-item=""
          data-state={open ? "current" : undefined}
          className={cn(
            MORE_CLASS,
            open && cn(PLAN_TAB_OPEN, planTabWords(true)),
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
          <ChevronDown data-icon="inline-end" aria-hidden="true" />
        </button>
      }
    >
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
      // As wide as its items need, each hint on one line, never wider than the
      // window, and a whole pixel wide.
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
            // The bar's one height (docs/RULES.md).
            buttonVariants({ variant: "ghost", size: "icon-sm" }),
            "text-muted max-md:size-7",
          )}
        >
          <Plus size={16} aria-hidden="true" />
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
