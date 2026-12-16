import { cn } from "cn";
import { ChevronDown, Copy, Layers, Pencil, Plus, Trash2 } from "lucide-react";
import {
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { termTagOf } from "~/core/catalog/term-tag";
import { shortTermName, termLabel } from "~/core/catalog/terms";
import { creditsLabel, planCredits } from "~/core/plans/credits";
import type { Plan, TermId } from "~/core/schema";
import { withFloor } from "~/lib/bar-folds";
import {
  BAR_CROWD_ATTR,
  BAR_PARTS,
  bandFloor,
  barPageHere,
  crowdFolds,
  crowdLevel,
  FIRST_BAR,
  floorThresholds,
  readFrame,
  rememberBar,
  rememberWidth,
  setCrowd,
  setTermFold,
  TERM_FOLDS,
} from "~/lib/boot-hints";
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
import type { BarCrowd } from "./bar-room";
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
  // This browser's schedules aren't read yet: no name, as none is known
  // (the owner, review round 16: "Never draw a wrong label"), its place
  // held at the width it last had.
  const hydrated = useWorkspace((s) => s.hydrated);
  const button = useRef<HTMLButtonElement>(null);
  useFolds(button, `${hydrated}\n${active?.name}\n${term?.id}\n${marked}`);
  useRememberedNameWidth(button, hydrated);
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
          aria-label={
            hydrated
              ? `${term.name}, ${active?.name ?? "no schedule yet"}`
              : term.name
          }
          // One control of the bar's one height, 28px, on one line
          // (docs/RULES.md, L6; review round 9: two lines made it 36px
          // beside 28px controls). Nothing in it is cut but the name: what
          // doesn't fit gives way whole, in the bar's one order
          // (`useFolds`), the term shortening before the schedule's name is
          // cut short, then goes; the term and the chevron always stay (the
          // owner, review rounds 15 and 16; the coordinator, round 19).
          // Its container is the bar's plans slot (./top-bar). As wide as
          // its words, on whole pixels (L6).
          className={cn(
            "flex h-7 w-whole min-w-0 max-w-full items-center gap-2 overflow-hidden whitespace-nowrap px-2 text-left outline-hidden transition-colors hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/30 data-popup-open:bg-hover",
            // Below 400px, 4px apart inside it (L6: one group), so a phone's
            // name fits beside its term and the problem count (review round 17).
            "max-[400px]:gap-1 max-[400px]:px-1",
            RADIUS.control,
          )}
        >
          {hydrated ? (
            <span
              data-plan-name-part=""
              // At fold 5 the name gives way by its end ("Copy of Sch…"),
              // never below 3rem, before it goes (fold 4): a phone's bar
              // says which schedule is open wherever a few letters of it
              // fit (the coordinator, review round 19), 8px from the term
              // below 400px too, so its "…" never runs into it.
              className="flex shrink-0 items-center gap-1 [[data-fold~='4']_&]:hidden [[data-fold~='5']_&]:min-w-12 [[data-fold~='5']_&]:shrink max-[400px]:[[data-fold~='5']_&]:mr-1"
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
            className="-ml-1 shrink-0 text-muted max-[400px]:ml-0 max-[400px]:size-3"
          />
        </button>
      }
    >
      {/* Named as "Term" and "Past terms" below are (the owner, review
          round 16); under a phone's sheet title, which says it, unseen. */}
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
 * The schedule's name's place while this browser's schedules are read: as
 * wide as it last was (the frame snapshot's `plan-name`), or on a first
 * visit as a new browser's "Schedule A", unseen, with a skeleton over it,
 * so the term after it never moves as the name comes.
 */
function NameHold() {
  return (
    <span
      data-plan-name-hold=""
      aria-hidden="true"
      className="grid shrink-0 items-center [[data-fold~='4']_&]:hidden"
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
 * The bar's one order from 768 to 1023px, each step folding all the one
 * before it did, so a wider window never shows less (the owner, review
 * round 16): the bar's levels and the plans control's own folds, 1
 * dropping the term's tag (before "Sign in"'s word, the owner's call), 2
 * shortening it again ("Sp ’27"), 3 the main schedule's mark, 5 the
 * schedule's name cut short to fit (never below 3rem), 4 dropping it. The
 * term is never more than "Spring ’27 Next" here, so it shows no more
 * than the term switcher from 1024px.
 */
export const PLANS_LADDER: readonly (readonly [BarCrowd, string])[] = [
  [0, ""],
  [1, ""],
  [2, ""],
  [3, ""],
  [4, ""],
  // The term's tag before "Sign in"'s word: for someone signed out, the
  // way to sign in matters more than "Next" (the owner, review round 16).
  [4, "1"],
  [6, "1"],
  [7, "1"],
  [7, "1 2"],
  [7, "1 2 3"],
  [7, "1 2 3 5"],
  [7, "1 2 4"],
];

/**
 * The window width below which a tablet's bar drops the term's tag
 * (`PLANS_LADDER`), as this browser last saw it, or a first visit's.
 */
function tagFrom(): number {
  const page = barPageHere();
  const key = `${page}:t`;
  return (
    (readFrame().bar?.[key] ??
      FIRST_BAR[key] ??
      FIRST_BAR[`${page.replace(/\.in$/, "")}:t`])?.[7] ?? 0
  );
}

/**
 * A phone's: "Sign in"'s word first (level 6, the one part of its bar a
 * level folds), then the plans control's own.
 */
const PHONE_LADDER: readonly (readonly [BarCrowd, string])[] = [
  [0, ""],
  [6, ""],
  [6, "1"],
  [6, "1 2"],
  // The main schedule's mark before its name (review round 17).
  [6, "1 2 3"],
  [6, "1 2 3 5"],
  [6, "1 2 4"],
];

/**
 * The first step of `PLANS_LADDER` at which the plans control shows whole,
 * decided whenever the room or what it says changes, before the paint,
 * each step tried on the control as it is, so what shows is a function of
 * the window's width and the words alone; kept for the next first paint.
 */
function useFolds(button: RefObject<HTMLButtonElement | null>, key: string) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: decided again when what it says changes
  useLayoutEffect(() => {
    const el = button.current;
    const room = el?.parentElement;
    if (!el || !room) return;
    const set = (fold: string) => {
      if (fold === "") el.removeAttribute("data-fold");
      else el.setAttribute("data-fold", fold);
    };
    const foldToRoom = () => {
      const width = window.innerWidth;
      // The plan tabs stand from 1024px (./bar-room decides there).
      if (width >= 1024 || !el.checkVisibility()) return;
      // A phone's never shows the term's tag where a tablet's bar at 768px
      // drops it (that bar's kept width for its tag, `tagFrom`), or a
      // wider window would show less (the owner, review round 16).
      const all =
        width >= 768
          ? PLANS_LADDER
          : tagFrom() > 768
            ? PHONE_LADDER.filter(([, fold]) => fold.includes("1"))
            : PHONE_LADDER;
      // While the page's face is coming, the bar's level stands (./bar-room).
      const was = crowdLevel(
        document.documentElement.getAttribute(BAR_CROWD_ATTR),
      );
      const ladder =
        document.fonts?.status === "loading"
          ? all.filter(([level]) => level === was)
          : all;
      // At least what the next band folds where it starts: the bar's at
      // 1024px for a tablet's, its tag too where that's gone there, a
      // tablet's at 768 for a phone's (review round 20: the wordmark, Next
      // and Feedback's word at 1001px, and not at 1024).
      const page = barPageHere();
      const floor = bandFloor(page, width);
      const dropsTag = width >= 768 && floor.term >= 2;
      const step = ([level, fold]: readonly [BarCrowd, string]) => ({
        parts: withFloor(
          Array.from({ length: level }, (_, i) => i + 1),
          floor.parts,
        ),
        fold:
          dropsTag && !fold.split(" ").includes("1")
            ? ["1", ...fold.split(" ").filter(Boolean)].sort().join(" ")
            : fold,
      });
      setTermFold(0);
      // How far short each step falls (below 0, its room to spare).
      const short = ladder.map((rung) => {
        const { parts, fold } = step(rung);
        setCrowd(parts);
        set(fold);
        return el.scrollWidth - room.clientWidth;
      });
      const fits = short.findIndex((n) => n <= 0.5);
      const rung = ladder[fits < 0 ? ladder.length - 1 : fits];
      const { parts, fold } = rung
        ? step(rung)
        : { parts: crowdFolds(), fold: "" };
      setCrowd(parts);
      set(fold);
      // As the head script draws it, from the tag's width kept below.
      setTermFold(width >= 768 && fold.includes("1") ? 1 : 0);
      if (ladder !== all) return;
      const at = [
        ...Array.from({ length: BAR_PARTS }, (_, i) => {
          const first = ladder.findIndex(([l]) => l > i);
          const before = short[first - 1];
          return before === undefined
            ? 0
            : Math.round((width + before - 0.5) * 100) / 100;
        }),
        // The window width below which the term's tag gives way here.
        ...Array.from({ length: TERM_FOLDS }, (_, i) => {
          if (i > 0) return 0;
          const first = ladder.findIndex(([, f]) => f.includes("1"));
          const before = short[first - 1];
          return before === undefined
            ? 0
            : Math.round((width + before - 0.5) * 100) / 100;
        }),
      ];
      // The floor across the band, for the head script and a phone's.
      rememberBar(
        page,
        width,
        floorThresholds(at, {
          ...floor,
          term: width >= 768 ? (dropsTag ? 1 : 0) : 0,
        }),
      );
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
    };
  }, [key]);
}
